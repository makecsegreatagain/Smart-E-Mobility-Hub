import type { TransferStatus } from "@prisma/client";
import { acceptsNewCommitment, honorsExistingCommitment } from "../domain/hub-service-availability.js";
import { assessRedistribution, suggestRedistribution } from "../domain/vehicle-redistribution.js";
import { HttpError } from "../http/errors.js";
import type { TransferRecord, TransferRepository } from "../repositories/transfer-repository.js";

const statusesByAction = {
  approve: "APPROVED",
  reject: "REJECTED",
  start: "IN_PROGRESS",
  complete: "COMPLETED",
  cancel: "CANCELLED",
} as const satisfies Record<string, TransferStatus>;

export type TransferAction = keyof typeof statusesByAction;

export interface TransferUpdate {
  expectedVersion: number;
  confirmed?: boolean;
  note?: string;
}

function possibleActions(status: TransferStatus) {
  return {
    approve: status === "PROPOSED",
    reject: status === "PROPOSED",
    start: status === "APPROVED",
    complete: status === "IN_PROGRESS",
    cancel: status === "PROPOSED" || status === "APPROVED" || status === "IN_PROGRESS",
  };
}

function requiredTransfer(record: TransferRecord | null): TransferRecord {
  if (!record) throw new HttpError(404, "TRANSFER_NOT_FOUND", "Không tìm thấy lượt điều chuyển.");
  return record;
}

function view(record: TransferRecord) {
  const { parkingBayId: _parkingBayId, ...vehicle } = record.vehicle;
  return { ...record, vehicle, actions: possibleActions(record.status) };
}

function checkHubServices(record: TransferRecord, newHold: boolean) {
  const serviceAllowed = newHold ? acceptsNewCommitment : honorsExistingCommitment;
  if (!serviceAllowed(record.sourceHub.rentalStatus)
    || !serviceAllowed(record.destinationHub.rentalStatus)
    || !serviceAllowed(record.destinationHub.parkingStatus)) {
    throw new HttpError(409, "TRANSFER_HUB_UNAVAILABLE", "Dịch vụ tại Hub nguồn hoặc Hub đích hiện không tiếp nhận lượt điều chuyển này.");
  }
}

export function createTransferService(repository: TransferRepository) {
  return {
    list(status?: TransferStatus) {
      return repository.read(async (database) => (await database.list(status)).map(view));
    },
    get(id: string) {
      return repository.read(async (database) => view(requiredTransfer(await database.find(id))));
    },
    distribution(reserve: number) {
      return repository.read(async (database) => {
        const asOf = new Date();
        const snapshot = await database.readDistribution(asOf);
        const references = new Map(snapshot.references.map((hub) => [hub.id, hub]));
        const hubs = assessRedistribution(snapshot.distribution, reserve).map(({ hubId, ...summary }) => ({
          hub: references.get(hubId)!,
          ...summary,
        }));
        return { asOf, reserve, hubs };
      });
    },
    generate(reserve: number, operatorId: string) {
      return repository.write({ operatorId }, async (database) => {
        const snapshot = await database.readDistribution(new Date());
        const suggestions = suggestRedistribution(snapshot.distribution, reserve, snapshot.planned);
        for (const suggestion of suggestions) await database.createProposal(suggestion, operatorId);
        return (await database.list("PROPOSED")).map(view);
      });
    },
    update(id: string, action: TransferAction, { expectedVersion, confirmed, note }: TransferUpdate, operatorId: string) {
      return repository.write({ transferId: id }, async (database) => {
        const record = requiredTransfer(await database.find(id));
        const targetStatus = statusesByAction[action];
        const requestedFrom = record.history.find((entry) => entry.version === expectedVersion)?.status;
        if ((action === "complete" || (action === "cancel" && requestedFrom === "IN_PROGRESS")) && confirmed !== true) {
          const message = action === "complete"
            ? "Hãy xác nhận mô phỏng rằng xe đã tới chỗ đỗ tại Hub đích."
            : "Hãy xác nhận mô phỏng rằng xe đã trở lại Hub nguồn trước khi hủy.";
          throw new HttpError(400, "TRANSFER_CONFIRMATION_REQUIRED", message);
        }
        const previous = record.history.find((entry) => entry.version === expectedVersion + 1);
        if (record.version !== expectedVersion) {
          if (previous?.status === targetStatus && previous.operator.id === operatorId && previous.note === (note ?? null)) {
            return view(record);
          }
          throw new HttpError(409, "TRANSFER_VERSION_CONFLICT", "Lượt điều chuyển đã thay đổi. Hãy tải lại trước khi thao tác.");
        }
        if (!possibleActions(record.status)[action]) {
          throw new HttpError(409, "TRANSFER_TRANSITION_INVALID", "Trạng thái hiện tại không cho phép thao tác này.");
        }
        let destinationBayId: string | undefined;
        if (action === "approve" || action === "start" || action === "complete") {
          const now = new Date();
          checkHubServices(record, action === "approve");
          const vehicle = await database.availableVehicle(record.vehicle.id, record.sourceHub.id, now, id);
          if (!vehicle) {
            throw new HttpError(409, "TRANSFER_VEHICLE_UNAVAILABLE", "Xe không còn ở Hub nguồn hoặc đang có cam kết khác.");
          }
          const approvedBayId = record.destinationBay?.id;
          const bay = action === "approve" || approvedBayId
            ? await database.availableDestinationBay(record.destinationHub.id, approvedBayId, now, id)
            : null;
          if (!bay) throw new HttpError(409, "TRANSFER_DESTINATION_FULL", "Hub đích không còn chỗ đỗ cho lượt điều chuyển này.");
          destinationBayId = bay.id;
          if (action === "complete") await database.moveVehicle(record, bay.id);
        }
        const advanced = await database.advance(id, expectedVersion + 1, targetStatus, operatorId, note, destinationBayId);
        return view(advanced);
      });
    },
  };
}

export type TransferService = ReturnType<typeof createTransferService>;
