import { IsIn, IsOptional, IsString, MinLength } from "class-validator";

export class UpdateAppUsersRolesDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  description?: string;

  @IsOptional()
  @IsString()
  @IsIn(["FOH", "BOH"])
  role_scope?: "FOH" | "BOH";
}
