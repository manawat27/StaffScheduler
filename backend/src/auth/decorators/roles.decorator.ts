import { SetMetadata } from "@nestjs/common";

export enum AppRole {
  ADMIN = "admin",
  FOH = "foh",
  BOH = "boh",
  FOH_MANAGER = "foh_manager",
  BOH_MANAGER = "boh_manager",
  HOST = "host",
  SERVER = "server",
  EXPO = "expo",
  BARTENDER = "bartender",
}

export const MANAGEMENT_ROLES = [
  AppRole.ADMIN,
  AppRole.FOH_MANAGER,
  AppRole.BOH_MANAGER,
];

export const TIME_OFF_APPROVER_ROLES = [
  AppRole.ADMIN,
  AppRole.FOH_MANAGER,
  AppRole.BOH_MANAGER,
];

export const ROLES_KEY = "roles";

export const Roles = (...roles: AppRole[]) => SetMetadata(ROLES_KEY, roles);
