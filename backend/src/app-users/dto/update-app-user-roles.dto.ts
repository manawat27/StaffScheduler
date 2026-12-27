import { IsArray, ArrayNotEmpty, IsString } from "class-validator";

export class UpdateAppUserRolesDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  roles: string[];
}
