import type { ErrorRequestHandler, RequestHandler } from "express";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const notFound: RequestHandler = (_request, _response, next) => {
  next(new HttpError(404, "NOT_FOUND", "Không tìm thấy đường dẫn API."));
};

export const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  if (error instanceof HttpError) {
    response.status(error.status).json({ error: { code: error.code, message: error.message } });
    return;
  }

  if (error instanceof URIError) {
    response.status(400).json({ error: { code: "INVALID_PATH", message: "Đường dẫn API không hợp lệ." } });
    return;
  }

  if (error && typeof error === "object" && "type" in error) {
    if (error.type === "entity.parse.failed" || error.type === "request.size.invalid" || error.type === "request.aborted") {
      response.status(400).json({ error: { code: "INVALID_JSON", message: "Nội dung JSON không hợp lệ." } });
      return;
    }
    if (error.type === "entity.too.large") {
      response.status(413).json({ error: { code: "PAYLOAD_TOO_LARGE", message: "Dữ liệu gửi lên vượt giới hạn cho phép." } });
      return;
    }
    if (error.type === "encoding.unsupported" || error.type === "charset.unsupported") {
      response.status(415).json({ error: { code: "UNSUPPORTED_MEDIA_TYPE", message: "Mã hóa nội dung không được hỗ trợ." } });
      return;
    }
  }

  console.error(error instanceof Error ? error.name : "Unhandled API error");
  response.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Máy chủ chưa thể xử lý yêu cầu." } });
};
