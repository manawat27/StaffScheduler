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
import { StaffProfile } from "src/staff-profile/entities/staff-profile.entity";
import { Position } from "src/position/entities/position.entity";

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

  private get staffProfileRepository(): Repository<StaffProfile> {
    const connection = this.request.dbConnection as DataSource;
    if (!connection) {
      throw new Error("Database connection not set on request");
    }
    return connection.getRepository(StaffProfile);
  }

  private get positionRepository(): Repository<Position> {
    const connection = this.request.dbConnection as DataSource;
    if (!connection) {
      throw new Error("Database connection not set on request");
    }
    return connection.getRepository(Position);
  }

  async create(createAppUserDto: CreateAppUserDto) {
    const createAppUser = this.appUserRepository.create({
      ...createAppUserDto,
    });
    return this.appUserRepository.save(createAppUser);
  }

  async update(uuid: string, updateAppUserDto: UpdateAppUserDto) {
    await this.appUserRepository.update(uuid, {
      ...updateAppUserDto,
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
    return this.appUserRepository
      .createQueryBuilder("appUser")
      .innerJoin(
        AppUserRoleAssignment,
        "roleAssignment",
        "roleAssignment.user_uuid = appUser.uuid",
      )
      .where("roleAssignment.role_code = :roleCode", { roleCode })
      .andWhere("appUser.enabled = :enabled", { enabled: true })
      .orderBy("appUser.user_name", "ASC")
      .getMany();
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

    const roleByCode = new Map(
      existingRoleRecords.map((roleRecord) => [roleRecord.code, roleRecord]),
    );
    for (const roleRecord of existingRoleRecords) {
      if (roleRecord.role_type === "LEGACY") {
        throw new BadRequestException(
          `Legacy role '${roleRecord.code}' is no longer supported`,
        );
      }
    }

    const roleCodesToAssign = Array.from(new Set(normalizedRoleCodes));
    const primaryRoleCodes = new Set([
      "admin",
      "foh",
      "boh",
      "foh_manager",
      "boh_manager",
    ]);

    const assignedPrimaryRoles = roleCodesToAssign.filter((roleCode) =>
      primaryRoleCodes.has(roleCode),
    );
    if (assignedPrimaryRoles.length !== 1) {
      throw new BadRequestException(
        "Exactly one primary role is required (admin, foh, boh, foh_manager, boh_manager)",
      );
    }
    const primaryRoleCode = assignedPrimaryRoles[0];
    const expectedScope =
      primaryRoleCode === "foh" || primaryRoleCode === "foh_manager"
        ? "FOH"
        : primaryRoleCode === "boh" || primaryRoleCode === "boh_manager"
          ? "BOH"
          : null;

    if (expectedScope) {
      const invalidScopedSubRoles: string[] = [];
      for (const roleCode of roleCodesToAssign) {
        const roleRecord = roleByCode.get(roleCode);
        if (
          roleRecord &&
          roleRecord.role_type === "SUB" &&
          roleRecord.role_scope !== expectedScope
        ) {
          invalidScopedSubRoles.push(roleRecord.code);
        }
      }

      if (invalidScopedSubRoles.length > 0) {
        throw new BadRequestException(
          `Sub-roles must match primary scope ${expectedScope}. Invalid roles: ${invalidScopedSubRoles.join(", ")}`,
        );
      }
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

    const staffProfile = await this.staffProfileRepository.findOne({
      where: { user_uuid: uuid },
    });
    const preferredPositionRoleCodes = roleCodesToAssign.filter(
      (roleCode) => roleByCode.get(roleCode)?.role_type === "SUB",
    );

    if (preferredPositionRoleCodes.length === 0) {
      if (roleCodesToAssign.includes("foh_manager")) {
        preferredPositionRoleCodes.push("foh_manager");
      } else if (roleCodesToAssign.includes("boh_manager")) {
        preferredPositionRoleCodes.push("boh_manager");
      }
    }

    let derivedPositionId: string | null = null;
    if (preferredPositionRoleCodes.length > 0) {
      const positionsByRoleCode = await this.positionRepository.find({
        where: {
          role_code: In(preferredPositionRoleCodes),
          is_active: true,
        },
      });

      if (positionsByRoleCode.length === 0 && staffProfile) {
        throw new BadRequestException(
          `No active position mapping found for role(s): ${preferredPositionRoleCodes.join(", ")}`,
        );
      }

      const positionByRoleCode = new Map(
        positionsByRoleCode.map((position) => [position.role_code, position]),
      );

      if (staffProfile?.position_id) {
        const currentPosition = positionsByRoleCode.find(
          (position) => position.id === staffProfile.position_id,
        );
        if (currentPosition) {
          derivedPositionId = currentPosition.id;
        }
      }

      if (!derivedPositionId) {
        for (const roleCode of preferredPositionRoleCodes) {
          const mappedPosition = positionByRoleCode.get(roleCode);
          if (mappedPosition) {
            derivedPositionId = mappedPosition.id;
            break;
          }
        }
      }
    }

    if (staffProfile) {
      await this.staffProfileRepository.update(staffProfile.id, {
        position_id: derivedPositionId,
        who_updated: assignedBy,
      });
    }

    await this.appUserRepository.update(uuid, {
      who_updated: assignedBy,
    });

    return this.findOne(uuid);
  }
}
