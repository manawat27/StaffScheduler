import {
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { REQUEST } from "@nestjs/core";
import { Request } from "express";
import { DataSource, Repository } from "typeorm";
import { StaffProfile } from "./entities/staff-profile.entity";
import { CreateStaffProfileDto } from "./dto/create-staff-profile.dto";
import { UpdateStaffProfileDto } from "./dto/update-staff-profile.dto";
import { Position } from "src/position/entities/position.entity";
import { AppUserService } from "src/app-users/app-users.service";

@Injectable()
export class StaffProfileService {
  private readonly logger = new Logger(StaffProfileService.name);

  constructor(
    @Inject(REQUEST) private readonly request: Request,
    @Inject(forwardRef(() => AppUserService))
    private readonly appUserService: AppUserService,
  ) {}

  private get repository(): Repository<StaffProfile> {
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

  private async syncUserRolesFromPosition(
    userUuid: string,
    positionId: string | null | undefined,
    actor: string,
  ) {
    if (!positionId) return;

    const position = await this.positionRepository.findOne({
      where: { id: positionId, is_active: true },
    });
    if (!position?.role_code) return;

    const user = await this.appUserService.findOne(userUuid);
    const currentRoleCodes = (user?.role_assignments || []).map(
      (assignment) => assignment.role_code,
    );

    const primaryRoleCandidates = [
      "admin",
      "foh",
      "boh",
      "foh_manager",
      "boh_manager",
    ];

    let primaryRoleCode = currentRoleCodes.find((roleCode) =>
      primaryRoleCandidates.includes(roleCode),
    );

    if (!primaryRoleCode) {
      primaryRoleCode = position.role_scope === "BOH" ? "boh" : "foh";
    }

    await this.appUserService.setUserRoles(
      userUuid,
      [primaryRoleCode, position.role_code],
      actor,
    );
  }

  async findAll() {
    return this.repository.find({
      relations: ["position", "availability", "app_users"],
      order: { priority: "DESC" },
    });
  }

  async findActive() {
    return this.repository.find({
      where: { is_active: true },
      relations: ["position", "availability"],
      order: { priority: "DESC" },
    });
  }

  async findOne(id: string) {
    return this.repository.findOne({
      where: { id },
      relations: ["position", "availability"],
    });
  }

  async findByUserUuid(userUuid: string) {
    return this.repository.findOne({
      where: { user_uuid: userUuid },
      relations: ["position", "availability"],
    });
  }

  async create(dto: CreateStaffProfileDto) {
    const entity = this.repository.create(dto);
    const created = await this.repository.save(entity);
    await this.syncUserRolesFromPosition(
      created.user_uuid,
      created.position_id,
      dto.who_created || "system",
    );
    return this.repository.findOne({
      where: { id: created.id },
      relations: ["position", "availability", "app_users"],
    });
  }

  async update(id: string, dto: UpdateStaffProfileDto) {
    const profile = await this.repository.findOne({ where: { id } });
    if (!profile) {
      throw new NotFoundException(`Staff profile ${id} not found`);
    }
    await this.repository.update(id, dto);
    const updated = await this.repository.findOne({
      where: { id },
      relations: ["position", "availability"],
    });

    if (updated?.position_id) {
      await this.syncUserRolesFromPosition(
        updated.user_uuid,
        updated.position_id,
        dto.who_updated || "system",
      );
    }

    return this.repository.findOne({
      where: { id },
      relations: ["position", "availability", "app_users"],
    });
  }
}
