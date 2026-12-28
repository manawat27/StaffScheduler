import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, Not, Repository } from "typeorm";
import { AppUsersRoles } from "./entities/app-users-roles.entity";
import { Request } from "express";
import { REQUEST } from "@nestjs/core";
import { CreateAppUsersRolesDto } from "./dto/create-app-users-roles.dto";
import { UpdateAppUsersRolesDto } from "./dto/update-app-users-roles.dto";
import { AppUserRoleAssignment } from "src/app-users/entities/app-user-role-assignment.entity";
import { Position } from "src/position/entities/position.entity";

@Injectable()
export class AppUsersRolesService {
  constructor(@Inject(REQUEST) private readonly request: Request) {}

  private get appUsersRolesRepository(): Repository<AppUsersRoles> {
    const connection = this.request.dbConnection as DataSource;
    if (!connection) {
      throw new Error('Database connection not set on request');
    }
    return connection.getRepository(AppUsersRoles);
  }

  private get appUserRolesRepository(): Repository<AppUserRoleAssignment> {
    const connection = this.request.dbConnection as DataSource;
    if (!connection) {
      throw new Error("Database connection not set on request");
    }
    return connection.getRepository(AppUserRoleAssignment);
  }

  private get positionRepository(): Repository<Position> {
    const connection = this.request.dbConnection as DataSource;
    if (!connection) {
      throw new Error("Database connection not set on request");
    }
    return connection.getRepository(Position);
  }

  findAll() {
    return this.appUsersRolesRepository.find({
      where: { role_type: Not("LEGACY") },
      order: { role_type: "ASC", role_scope: "ASC", code: "ASC" },
    });
  }

  findDynamicRoles() {
    return this.appUsersRolesRepository.find({
      where: { role_type: "SUB" },
      order: { role_scope: "ASC", code: "ASC" },
    });
  }

  async findByCode(code: string): Promise<AppUsersRoles> {
    return this.appUsersRolesRepository.findOne({
      where: {
        code,
      },
    });
  }

  async createDynamicRole(dto: CreateAppUsersRolesDto, whoCreated: string) {
    const code = dto.code.trim().toLowerCase();

    const existing = await this.findByCode(code);
    if (existing) {
      throw new BadRequestException(`Role code '${code}' already exists`);
    }

    const role = this.appUsersRolesRepository.create({
      code,
      description: dto.description.trim(),
      role_type: "SUB",
      role_scope: dto.role_scope,
      is_system: false,
      effective_date: new Date(),
      expiry_date: new Date("2099-12-31T23:59:59Z"),
      who_created: whoCreated,
      who_updated: whoCreated,
    });

    const savedRole = await this.appUsersRolesRepository.save(role);

    const existingPosition = await this.positionRepository.findOne({
      where: [{ role_code: code }, { name: dto.description.trim() }],
    });

    if (existingPosition) {
      existingPosition.role_code = code;
      existingPosition.role_scope = dto.role_scope;
      existingPosition.description = dto.description.trim();
      existingPosition.is_active = true;
      existingPosition.who_updated = whoCreated;
      await this.positionRepository.save(existingPosition);
    } else {
      const position = this.positionRepository.create({
        name: dto.description.trim(),
        description: dto.description.trim(),
        role_code: code,
        role_scope: dto.role_scope,
        is_active: true,
        who_created: whoCreated,
        who_updated: whoCreated,
      });
      await this.positionRepository.save(position);
    }

    return savedRole;
  }

  async updateDynamicRole(
    code: string,
    dto: UpdateAppUsersRolesDto,
    whoUpdated: string,
  ) {
    const role = await this.findByCode(code);
    if (!role) {
      throw new NotFoundException(`Role '${code}' not found`);
    }
    if (role.role_type !== "SUB") {
      throw new BadRequestException("Only dynamic sub-roles can be updated");
    }

    role.description = dto.description?.trim() || role.description;
    role.role_scope = dto.role_scope || role.role_scope;
    role.who_updated = whoUpdated;
    const savedRole = await this.appUsersRolesRepository.save(role);

    const linkedPosition = await this.positionRepository.findOne({
      where: { role_code: code },
    });

    if (linkedPosition) {
      linkedPosition.name = savedRole.description;
      linkedPosition.description = savedRole.description;
      linkedPosition.role_scope = savedRole.role_scope;
      linkedPosition.who_updated = whoUpdated;
      await this.positionRepository.save(linkedPosition);
    }

    return savedRole;
  }

  async deleteDynamicRole(code: string) {
    const role = await this.findByCode(code);
    if (!role) {
      throw new NotFoundException(`Role '${code}' not found`);
    }
    if (role.role_type !== "SUB") {
      throw new BadRequestException("Only dynamic sub-roles can be deleted");
    }
    if (role.is_system) {
      throw new BadRequestException("System roles cannot be deleted");
    }

    const assignmentCount = await this.appUserRolesRepository.count({
      where: { role_code: code },
    });
    if (assignmentCount > 0) {
      throw new BadRequestException(
        "Cannot delete role while it is assigned to users",
      );
    }

    const linkedPosition = await this.positionRepository.findOne({
      where: { role_code: code },
    });
    if (linkedPosition) {
      linkedPosition.is_active = false;
      linkedPosition.who_updated = "system";
      await this.positionRepository.save(linkedPosition);
    }

    await this.appUsersRolesRepository.delete({ code });
  }
}
