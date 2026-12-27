import { AppUsersRoles } from "src/app-users-roles/entities/app-users-roles.entity";
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from "typeorm";
import { AppUsers } from "./app-users.entity";

@Entity({ name: "app_user_roles" })
export class AppUserRoleAssignment {
  @PrimaryColumn({ name: "user_uuid", type: "uuid" })
  user_uuid: string;

  @PrimaryColumn({ name: "role_code", type: "varchar", length: 50 })
  role_code: string;

  @ManyToOne(() => AppUsers, (user) => user.role_assignments, {
    onDelete: "CASCADE",
  })
  @JoinColumn({ name: "user_uuid", referencedColumnName: "uuid" })
  user: AppUsers;

  @ManyToOne(() => AppUsersRoles, (role) => role.user_assignments)
  @JoinColumn({ name: "role_code", referencedColumnName: "code" })
  role: AppUsersRoles;

  @Column({ name: "assigned_by", nullable: true })
  assigned_by: string;

  @CreateDateColumn({ name: "assigned_at" })
  assigned_at: Date;
}
