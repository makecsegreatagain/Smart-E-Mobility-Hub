import type { RequestHandler } from "express";
import { currentAccount, readSessionToken, sessionCookieName, sessionCookieOptions } from "../http/account-middleware.js";
import { parseLogin, parseProfile, parseRegistration } from "../http/account-validation.js";
import type { AccountService } from "../services/account-service.js";

export function createAccountController(service: AccountService, secureCookies: boolean) {
  const register: RequestHandler = async (request, response) => {
    const account = await service.register(parseRegistration(request.body));
    response.status(201).json({ data: account });
  };

  const login: RequestHandler = async (request, response) => {
    const { email, password } = parseLogin(request.body);
    const { token, expiresAt, account } = await service.login(email, password, readSessionToken(request));
    response.cookie(sessionCookieName, token, { ...sessionCookieOptions(request, secureCookies), expires: expiresAt });
    response.json({ data: account });
  };

  const getMe: RequestHandler = (_request, response) => {
    response.json({ data: currentAccount(response) });
  };

  const updateProfile: RequestHandler = async (request, response) => {
    const { displayName } = parseProfile(request.body);
    const account = await service.updateProfile(currentAccount(response).id, displayName);
    response.json({ data: account });
  };

  const logout: RequestHandler = async (request, response) => {
    await service.logout(readSessionToken(request));
    response.clearCookie(sessionCookieName, sessionCookieOptions(request, secureCookies));
    response.status(204).end();
  };

  return { register, login, getMe, updateProfile, logout };
}
