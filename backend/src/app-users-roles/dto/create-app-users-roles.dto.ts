import { IsIn, IsString, MinLength } from "class-validator";

export class CreateAppUsersRolesDto {
  @IsString()
  @MinLength(2)
  code: string;

  @IsString()
  @MinLength(2)
  description: string;

  @IsString()
  @IsIn(["FOH", "BOH"])
  role_scope: "FOH" | "BOH";
}
