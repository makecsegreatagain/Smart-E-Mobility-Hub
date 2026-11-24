import { json, Router, type RequestHandler } from "express";
import { createAccountController } from "../controllers/account-controller.js";
import { createCredentialRateLimit, noStore, protectMutation, requireJson } from "../http/account-middleware.js";
import type { AccountService } from "../services/account-service.js";

export function createAccountRoutes(service: AccountService, requireSession: RequestHandler, secureCookies: boolean) {
  const router = Router();
  const controller = createAccountController(service, secureCookies);
  const limitCredentials = createCredentialRateLimit();
  const readJson = json({ limit: "8kb", inflate: false });

  router.use(noStore);
  router.post("/register", protectMutation, limitCredentials, requireJson, readJson, controller.register);
  router.post("/login", protectMutation, limitCredentials, requireJson, readJson, controller.login);
  router.get("/me", requireSession, controller.getMe);
  router.patch("/me", protectMutation, requireSession, requireJson, readJson, controller.updateProfile);
  router.post("/logout", protectMutation, controller.logout);

  return router;
}
