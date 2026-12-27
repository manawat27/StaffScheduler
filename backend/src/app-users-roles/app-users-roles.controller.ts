import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { AppUsersRolesService } from "./app-users-roles.service";
import { ConnectionInterceptor } from "src/connection/connection.interceptor";
import { AuthGuard } from "@nestjs/passport";
import {
  MANAGEMENT_ROLES,
  Roles,
} from "src/auth/decorators/roles.decorator";
import { RolesGuard } from "src/auth/roles.guard";
import { User } from "src/auth/decorators/user.decorator";
import { AuthenticatedUser } from "src/auth/jwt.strategy";
import { CreateAppUsersRolesDto } from "./dto/create-app-users-roles.dto";
import { UpdateAppUsersRolesDto } from "./dto/update-app-users-roles.dto";

@UseInterceptors(ConnectionInterceptor)
@UseGuards(AuthGuard("jwt"), RolesGuard)
@Controller("app-user-role")
export class AppUsersRolesController {
  constructor(private readonly appUsersRolesService: AppUsersRolesService) {}

  @Get()
  @Roles(...MANAGEMENT_ROLES)
  findAll() {
    return this.appUsersRolesService.findAll();
  }

  @Get("dynamic")
  @Roles(...MANAGEMENT_ROLES)
  findDynamicRoles() {
    return this.appUsersRolesService.findDynamicRoles();
  }

  @Post("dynamic")
  @Roles(...MANAGEMENT_ROLES)
  createDynamicRole(
    @Body() dto: CreateAppUsersRolesDto,
    @User() user: AuthenticatedUser,
  ) {
    return this.appUsersRolesService.createDynamicRole(dto, user.id);
  }

  @Patch("dynamic/:code")
  @Roles(...MANAGEMENT_ROLES)
  updateDynamicRole(
    @Param("code") code: string,
    @Body() dto: UpdateAppUsersRolesDto,
    @User() user: AuthenticatedUser,
  ) {
    return this.appUsersRolesService.updateDynamicRole(code, dto, user.id);
  }

  @Delete("dynamic/:code")
  @Roles(...MANAGEMENT_ROLES)
  async deleteDynamicRole(@Param("code") code: string) {
    await this.appUsersRolesService.deleteDynamicRole(code);
    return { deleted: true, code };
  }
}
