import { forwardRef, Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { StaffProfile } from "./entities/staff-profile.entity";
import { StaffProfileController } from "./staff-profile.controller";
import { StaffProfileService } from "./staff-profile.service";
import { AppUserModule } from "src/app-users/app-users.module";

@Module({
  imports: [
    TypeOrmModule.forFeature([StaffProfile]),
    forwardRef(() => AppUserModule),
  ],
  controllers: [StaffProfileController],
  providers: [StaffProfileService],
  exports: [StaffProfileService],
})
export class StaffProfileModule {}
