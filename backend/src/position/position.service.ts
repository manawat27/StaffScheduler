import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { REQUEST } from "@nestjs/core";
import { Request } from "express";
import { DataSource, Repository } from "typeorm";
import { Position } from "./entities/position.entity";
import { CreatePositionDto } from "./dto/create-position.dto";
import { UpdatePositionDto } from "./dto/update-position.dto";
import { AppUsersRoles } from "src/app-users-roles/entities/app-users-roles.entity";

@Injectable()
export class PositionService {
  private readonly logger = new Logger(PositionService.name);

  constructor(@Inject(REQUEST) private readonly request: Request) {}

  private get repository(): Repository<Position> {
    const connection = this.request.dbConnection as DataSource;
    if (!connection) {
      throw new Error("Database connection not set on request");
    }
    return connection.getRepository(Position);
  }

  private get appUsersRolesRepository(): Repository<AppUsersRoles> {
    const connection = this.request.dbConnection as DataSource;
    if (!connection) {
      throw new Error("Database connection not set on request");
    }
    return connection.getRepository(AppUsersRoles);
  }

  private normalizeCodeFromName(name: string): string {
    return name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
  }

  async findAll() {
    return this.repository.find({ order: { name: "ASC" } });
  }

  async findActive() {
    return this.repository.find({
      where: { is_active: true },
      order: { name: "ASC" },
    });
  }

  async findOne(id: string) {
    return this.repository.findOne({ where: { id } });
  }

  async create(dto: CreatePositionDto) {
    const roleScope = dto.role_scope;
    if (!roleScope || (roleScope !== "FOH" && roleScope !== "BOH")) {
      throw new BadRequestException(
        "role_scope is required and must be FOH or BOH",
      );
    }

    const roleCode = dto.role_code || this.normalizeCodeFromName(dto.name);
    const existingRole = await this.appUsersRolesRepository.findOne({
      where: { code: roleCode },
    });

    if (existingRole && existingRole.role_type !== "SUB") {
      throw new BadRequestException(
        `Role code '${roleCode}' already exists and is not a sub-role`,
      );
    }

    if (!existingRole) {
      const newRole = this.appUsersRolesRepository.create({
        code: roleCode,
        description: dto.name.trim(),
        role_type: "SUB",
        role_scope: roleScope,
        is_system: false,
        effective_date: new Date(),
        expiry_date: new Date("2099-12-31T23:59:59Z"),
        who_created: dto.who_created || "system",
        who_updated: dto.who_created || "system",
      });
      await this.appUsersRolesRepository.save(newRole);
    }

    const entity = this.repository.create({
      ...dto,
      role_code: roleCode,
      role_scope: roleScope,
    });
    return this.repository.save(entity);
  }

  async update(id: string, dto: UpdatePositionDto) {
    const position = await this.repository.findOne({ where: { id } });
    if (!position) {
      throw new NotFoundException(`Position ${id} not found`);
    }

    const roleCode = dto.role_code || position.role_code;
    const roleScope = dto.role_scope || position.role_scope;

    if (!roleCode) {
      throw new BadRequestException("role_code is required for position update");
    }
    if (!roleScope || (roleScope !== "FOH" && roleScope !== "BOH")) {
      throw new BadRequestException("role_scope must be FOH or BOH");
    }

    const role = await this.appUsersRolesRepository.findOne({
      where: { code: roleCode },
    });
    if (!role) {
      throw new BadRequestException(`Linked role '${roleCode}' not found`);
    }
    if (role.role_type !== "SUB") {
      throw new BadRequestException("Linked role must be a SUB role");
    }

    role.description = (dto.name || position.name).trim();
    role.role_scope = roleScope;
    role.who_updated = dto.who_updated || "system";
    await this.appUsersRolesRepository.save(role);

    await this.repository.update(id, {
      ...dto,
      role_code: roleCode,
      role_scope: roleScope,
    });
    return this.repository.findOne({ where: { id } });
  }
}
