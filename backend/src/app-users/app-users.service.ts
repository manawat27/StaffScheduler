import {
  BadRequestException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, In, Repository } from "typeorm";
import { AppUsers } from "./entities/app-users.entity";
import { CreateAppUserDto } from "./dto/create-app-users.dto";
import { entityRelations } from "../util/constants";
import sharp from "sharp";
import { REQUEST } from "@nestjs/core";
import { Request } from "express";
import { UpdateAppUserDto } from "./dto/update-app-users.dto";
import { AppUserDto } from "./dto/app-users.dto";
import { AuthenticatedUser } from "src/auth/jwt.strategy";
import { KeycloakUserService } from "src/keycloak-user/keycloak-user.service";
import { UpdateKeycloakUserDto } from "src/keycloak-user/dto/update-keycloak-user.dto";
import { AppUsersRoles } from "src/app-users-roles/entities/app-users-roles.entity";
import { AppUserRoleAssignment } from "./entities/app-user-role-assignment.entity";

const relations = entityRelations.AppUser;

interface Params {
  limit: number;
  page: number;
  sortBy: string;
  sortOrder: "asc" | "desc";
  filters: {
    buildingId: string;
    tenantId: string;
    isOutstandingInsurance: string;
  };
}

@Injectable()
export class AppUserService {
  private readonly logger = new Logger(AppUserService.name);
  constructor(
    @Inject(REQUEST) private readonly request: Request,
    @Inject(forwardRef(() => KeycloakUserService))
    private readonly keycloakUserService: KeycloakUserService,
  ) {}

  private get appUserRepository(): Repository<AppUsers> {
    const connection = this.request.dbConnection as DataSource;
    if (!connection) {
      throw new Error("Database connection not set on request");
    }
    return connection.getRepository(AppUsers);
  }

  private get appUserRolesRepository(): Repository<AppUserRoleAssignment> {
    const connection = this.request.dbConnection as DataSource;
    if (!connection) {
      throw new Error("Database connection not set on request");
    }
    return connection.getRepository(AppUserRoleAssignment);
  }

  private get appUsersRolesRepository(): Repository<AppUsersRoles> {
    const connection = this.request.dbConnection as DataSource;
    if (!connection) {
      throw new Error("Database connection not set on request");
    }
    return connection.getRepository(AppUsersRoles);
  }

  async create(createAppUserDto: CreateAppUserDto) {
    const roleCode =
      typeof createAppUserDto.role === "string"
        ? createAppUserDto.role
        : createAppUserDto.role?.code;
    const createAppUser = this.appUserRepository.create({
      ...createAppUserDto,
      role: roleCode ? ({ code: roleCode } as AppUsersRoles) : undefined,
    });
    return this.appUserRepository.save(createAppUser);
  }

  async update(uuid: string, updateAppUserDto: UpdateAppUserDto) {
    const roleCode =
      typeof updateAppUserDto.role === "string"
        ? updateAppUserDto.role
        : updateAppUserDto.role?.code;
    await this.appUserRepository.update(uuid, {
      ...updateAppUserDto,
      role: roleCode ? ({ code: roleCode } as AppUsersRoles) : undefined,
    });
    return this.appUserRepository.findOne({ where: { uuid } });
  }

  async delete(uuid: string): Promise<void> {
    await this.appUserRepository.delete(uuid); // may want to make this a soft delete in the future
  }

  async disable(uuid: string, userId: string): Promise<void> {
    //await this.appUserRepository.delete(uuid); // may want to make this a soft delete in the future
    await this.appUserRepository.update(uuid, {
      enabled: false,
      who_updated: userId,
    });
  }

  async enable(uuid: string, userId: string): Promise<void> {
    await this.appUserRepository.update(uuid, {
      enabled: true,
      who_updated: userId,
    });
  }

  findAll() {
    return this.appUserRepository.find({
      order: { user_name: "ASC", when_created: "DESC" },
    });
  }

  findUsersByRole(roleCode: string) {
    return this.appUserRepository.find({
      where: { role: { code: roleCode }, enabled: true },
      relations: ["role"],
    });
  }

  async findOne(uuid: string) {
    return this.appUserRepository.findOne({ where: { uuid }, relations });
  }

  findByUuids(uuids: string[]) {
    return this.appUserRepository.find({
      where: { uuid: In(uuids) },
      relations,
    });
  }

  findByUsername(username: string) {
    return this.appUserRepository.findOne({ where: { user_name: username } });
  }

  private normalizeRoleCodes(roleCodes: string[]): string[] {
    return Array.from(
      new Set(
        (roleCodes || [])
          .map((roleCode) => roleCode?.trim())
          .filter((roleCode): roleCode is string => !!roleCode),
      ),
    );
  }

  private getCompatibilityRoleCode(roleCodes: string[]): string {
    const priorities = [
      "admin",
      "foh_manager",
      "boh_manager",
      "foh",
      "boh",
      "host",
      "server",
      "expo",
      "bartender",
    ];

    for (const roleCode of priorities) {
      if (roleCodes.includes(roleCode)) {
        return roleCode;
      }
    }

    return roleCodes[0];
  }

  async setUserRoles(uuid: string, roleCodes: string[], assignedBy: string) {
    const normalizedRoleCodes = this.normalizeRoleCodes(roleCodes);
    if (normalizedRoleCodes.length === 0) {
      throw new BadRequestException("At least one role must be assigned");
    }

    const user = await this.appUserRepository.findOne({ where: { uuid } });
    if (!user) {
      throw new NotFoundException(`User with ID ${uuid} not found`);
    }

    const existingRoleRecords = await this.appUsersRolesRepository.find({
      where: { code: In(normalizedRoleCodes) },
    });
    if (existingRoleRecords.length !== normalizedRoleCodes.length) {
      const existingRoleCodes = new Set(
        existingRoleRecords.map((record) => record.code),
      );
      const missingRoles = normalizedRoleCodes.filter(
        (code) => !existingRoleCodes.has(code),
      );
      throw new BadRequestException(
        `Unknown role code(s): ${missingRoles.join(", ")}`,
      );
    }

    const expandedRoleCodes = new Set(normalizedRoleCodes);
    for (const roleRecord of existingRoleRecords) {
      if (roleRecord.role_type === "LEGACY") {
        throw new BadRequestException(
          `Legacy role '${roleRecord.code}' is no longer supported`,
        );
      }
      if (roleRecord.role_type === "SUB" && roleRecord.role_scope === "FOH") {
        expandedRoleCodes.add("foh");
      }
      if (roleRecord.role_type === "SUB" && roleRecord.role_scope === "BOH") {
        expandedRoleCodes.add("boh");
      }
    }

    const roleCodesToAssign = Array.from(expandedRoleCodes);
    const mainRoles = new Set([
      "admin",
      "foh",
      "boh",
      "foh_manager",
      "boh_manager",
    ]);

    if (!roleCodesToAssign.some((roleCode) => mainRoles.has(roleCode))) {
      throw new BadRequestException(
        "At least one main role is required (admin, foh, boh, foh_manager, boh_manager)",
      );
    }

    const existingAssignments = await this.appUserRolesRepository.find({
      where: { user_uuid: uuid },
    });
    const existingAssignmentCodes = new Set(
      existingAssignments.map((assignment) => assignment.role_code),
    );

    const assignmentsToDelete = existingAssignments
      .filter((assignment) => !roleCodesToAssign.includes(assignment.role_code))
      .map((assignment) => assignment.role_code);

    if (assignmentsToDelete.length > 0) {
      await this.appUserRolesRepository.delete({
        user_uuid: uuid,
        role_code: In(assignmentsToDelete),
      });
    }

    const assignmentsToCreate = roleCodesToAssign
      .filter((roleCode) => !existingAssignmentCodes.has(roleCode))
      .map((roleCode) =>
        this.appUserRolesRepository.create({
          user_uuid: uuid,
          role_code: roleCode,
          assigned_by: assignedBy,
        }),
      );

    if (assignmentsToCreate.length > 0) {
      await this.appUserRolesRepository.save(assignmentsToCreate);
    }

    await this.appUserRepository.update(uuid, {
      role: { code: this.getCompatibilityRoleCode(roleCodesToAssign) },
      who_updated: assignedBy,
    });

    return this.findOne(uuid);
  }
}
