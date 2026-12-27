import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  InternalServerErrorException,
  forwardRef,
  Inject,
} from "@nestjs/common";
import { CreateKeycloakUserDto } from "./dto/create-keycloak-user.dto";
import { UpdateKeycloakUserDto } from "./dto/update-keycloak-user.dto";
import { AppUserService } from "src/app-users/app-users.service";
import { KeycloakConfig } from "./keycloak.config";
import {
  KeycloakUserRepresentation,
  KeycloakCreateUserResponse,
} from "./interfaces/keycloak-types.interface";
import { AxiosResponse } from "axios";
import { AuthenticatedUser } from "../auth/jwt.strategy";
import { v4 as uuidv4 } from "uuid";

@Injectable()
export class KeycloakUserService {
  private readonly logger = new Logger(KeycloakUserService.name);
  private readonly legacyRoleCodes = new Set([
    "general_manager",
    "front_of_house_manager",
  ]);

  constructor(
    @Inject(forwardRef(() => AppUserService))
    private readonly appUserService: AppUserService,
    private readonly keycloakConfig: KeycloakConfig,
  ) {}

  private normalizeRoleCodes(roleInput: unknown): string[] {
    if (!Array.isArray(roleInput)) {
      return [];
    }

    const roleCodes = roleInput
      .map((role) => {
        if (typeof role === "string") {
          return role.trim();
        }

        if (
          role &&
          typeof role === "object" &&
          "code" in role &&
          typeof (role as { code?: string }).code === "string"
        ) {
          return (role as { code: string }).code.trim();
        }

        return "";
      })
      .filter((roleCode): roleCode is string => !!roleCode);

    return Array.from(new Set(roleCodes));
  }

  private extractRequestedRoleCodes(payload: {
    role?: unknown;
    roles?: unknown;
  }): string[] {
    const roleCodes = this.normalizeRoleCodes(payload.roles);

    if (roleCodes.length > 0) {
      return roleCodes;
    }

    if (typeof payload.role === "string" && payload.role.trim()) {
      return [payload.role.trim()];
    }

    if (
      payload.role &&
      typeof payload.role === "object" &&
      "code" in payload.role &&
      typeof (payload.role as { code?: string }).code === "string" &&
      (payload.role as { code: string }).code.trim()
    ) {
      return [(payload.role as { code: string }).code.trim()];
    }

    return [];
  }

  private ensureNoLegacyRoleCodes(roleCodes: string[]) {
    const invalidRoleCodes = roleCodes.filter((roleCode) =>
      this.legacyRoleCodes.has(roleCode),
    );

    if (invalidRoleCodes.length > 0) {
      throw new BadRequestException(
        `Legacy role code(s) are no longer supported: ${invalidRoleCodes.join(", ")}`,
      );
    }
  }

  /**
   * Creates a new user in Keycloak and in the database
   * @param createKeycloakUserDto
   * @param authenticatedUser
   */
  async create(
    createKeycloakUserDto: CreateKeycloakUserDto,
    authenticatedUser: AuthenticatedUser,
  ): Promise<void> {
    try {
      const httpClient = await this.keycloakConfig.getHttpClient();
      const requestedRoleCodes =
        this.extractRequestedRoleCodes(createKeycloakUserDto);

      if (requestedRoleCodes.length === 0) {
        throw new BadRequestException("At least one role is required");
      }
      this.ensureNoLegacyRoleCodes(requestedRoleCodes);

      const userPayload: KeycloakUserRepresentation = {
        username: createKeycloakUserDto.user_name,
        email: createKeycloakUserDto.email,
        firstName: createKeycloakUserDto.first_name,
        lastName: createKeycloakUserDto.last_name,
        enabled: true,
      };

      // Create user in Keycloak
      const createUserResponse: AxiosResponse<KeycloakCreateUserResponse> =
        await httpClient.post("/users", userPayload);

      // Extract user ID from Location header
      const locationHeader = createUserResponse.headers.location;
      const userId = locationHeader.split("/").pop();

      // Get roles from keycloak & assign specified realm role(s) to user
      const roleRepresentations = await Promise.all(
        requestedRoleCodes.map(async (roleCode) => {
          const roleResponse = await httpClient.get(`/roles/${roleCode}`);
          return roleResponse.data;
        }),
      );
      await httpClient.post(
        `/users/${userId}/role-mappings/realm`,
        roleRepresentations,
      );

      // Retrieve the created user with full details
      const userResponse: AxiosResponse<KeycloakUserRepresentation> =
        await httpClient.get(`/users/${userId}`);
      const newUser = userResponse.data;

      // Send email to user to set their password
      const response = await httpClient.put(
        `/users/${userId}/execute-actions-email`,
        ["UPDATE_PASSWORD"],
        {
          params: {
            client_id: process.env.KEYCLOAK_CLIENT_ID,
            redirect_uri: process.env.FRONTEND_URL || "http://localhost:5173",
          },
        },
      );

      // Add the user to the same organization as the admin that is creating them
      await httpClient.post(
        `/organizations/${authenticatedUser.organizationId}/members`,
        newUser.id,
      );

      // Create the user in the database
      await this.appUserService.create({
        uuid: newUser.id,
        email: newUser.email,
        user_name: newUser.username,
        first_name: newUser.firstName,
        last_name: newUser.lastName,
        phone: createKeycloakUserDto.phone,
        role: requestedRoleCodes[0],
        enabled: true,
        who_created: authenticatedUser.id,
      });
      await this.appUserService.setUserRoles(
        newUser.id,
        requestedRoleCodes,
        authenticatedUser.id,
      );
      this.logger.log(`User created successfully: ${newUser.username}`);
    } catch (error) {
      this.logger.error("Failed to create user:", error);
      if (error.response?.status === 409) {
        throw new BadRequestException(
          "A user with this username or email already exists",
        );
      }
      throw new InternalServerErrorException(
        "Failed to create user in Keycloak",
      );
    }
  }

  /**
   * Updates a user's details in Keycloak and in the database
   * @param uuid
   * @param updateKeycloakUserDto
   */
  async update(
    uuid: string,
    updateKeycloakUserDto: UpdateKeycloakUserDto,
    who_updated: string,
  ) {
    try {
      const httpClient = await this.keycloakConfig.getHttpClient();

      // Check if the user exists
      const existingUserResponse: AxiosResponse<KeycloakUserRepresentation> =
        await httpClient.get(`/users/${uuid}`);
      const existingUser = existingUserResponse.data;
      const existingAppUser = await this.appUserService.findOne(uuid);

      if (!existingUser) {
        throw new NotFoundException(`User with ID ${uuid} not found`);
      } else {
        this.logger.log(`User found: ${existingUser.username}`);
      }

      // Prepare update data
      const updateData: Partial<KeycloakUserRepresentation> = {};
      if (updateKeycloakUserDto.user_name)
        updateData.username =
          updateKeycloakUserDto.user_name != ""
            ? updateKeycloakUserDto.user_name
            : "";
      if (updateKeycloakUserDto.email)
        updateData.email =
          updateKeycloakUserDto.email != "" ? updateKeycloakUserDto.email : "";
      if (updateKeycloakUserDto.first_name)
        updateData.firstName =
          updateKeycloakUserDto.first_name != ""
            ? updateKeycloakUserDto.first_name
            : "";
      if (updateKeycloakUserDto.last_name)
        updateData.lastName =
          updateKeycloakUserDto.last_name != ""
            ? updateKeycloakUserDto.last_name
            : "";
      if (updateKeycloakUserDto.enabled !== undefined)
        updateData.enabled = updateKeycloakUserDto.enabled;
      if (updateKeycloakUserDto.email_verified !== undefined)
        updateData.emailVerified = updateKeycloakUserDto.email_verified;
      updateData.attributes = { ...existingUser.attributes };
      if (updateKeycloakUserDto.phone)
        updateData.attributes.phone = [
          updateKeycloakUserDto.phone != "" ? updateKeycloakUserDto.phone : "",
        ];
      if (updateKeycloakUserDto.date_of_birth)
        updateData.attributes.dateOfBirth = [
          String(updateKeycloakUserDto.date_of_birth),
        ];
      if (updateKeycloakUserDto.country)
        updateData.attributes.country = [
          updateKeycloakUserDto.country != ""
            ? updateKeycloakUserDto.country
            : "",
        ];
      if (updateKeycloakUserDto.city)
        updateData.attributes.city = [
          updateKeycloakUserDto.city != "" ? updateKeycloakUserDto.city : "",
        ];
      if (updateKeycloakUserDto.postal_code)
        updateData.attributes.postalCode = [
          updateKeycloakUserDto.postal_code != ""
            ? updateKeycloakUserDto.postal_code
            : "",
        ];

      this.logger.log(`Updating user ${existingUser.username}`);

      // Update the user in Keycloak
      try {
        await httpClient.put(`/users/${uuid}`, {
          ...existingUser,
          ...updateData,
        });
        this.logger.log(`User updated in Keycloak: ${existingUser.username}`);
      } catch (error) {
        this.logger.error(`Failed to update user ${uuid} in Keycloak:`, error);
        if (error.response?.status === 409) {
          throw new BadRequestException("Username or email already exists");
        }
      }

      const requestedRoleCodes =
        this.extractRequestedRoleCodes(updateKeycloakUserDto);
      this.ensureNoLegacyRoleCodes(requestedRoleCodes);
      const requestedSingleRoleCode =
        requestedRoleCodes[0] ||
        (typeof updateKeycloakUserDto.role === "string"
          ? updateKeycloakUserDto.role
          : existingAppUser?.role?.code);

      if (!requestedSingleRoleCode) {
        throw new BadRequestException(
          "At least one role is required to update the user",
        );
      }

      if (requestedRoleCodes.length > 0) {
        // Update the user's role mappings
        const existingUserRoleMappings = await httpClient.get(
          `/users/${uuid}/role-mappings`,
        );
        const currentRealmMappings =
          existingUserRoleMappings.data.realmMappings || [];
        const currentRoleNames = new Set(
          currentRealmMappings.map((mapping: { name: string }) => mapping.name),
        );

        const roleRepresentations = await Promise.all(
          requestedRoleCodes.map(async (roleCode) => {
            const roleResponse = await httpClient.get(`/roles/${roleCode}`);
            return roleResponse.data;
          }),
        );

        const requestedRoleNames = new Set(
          roleRepresentations.map((roleRepresentation) => roleRepresentation.name),
        );

        const rolesToRemove = currentRealmMappings.filter(
          (role: { name: string }) =>
            !requestedRoleNames.has(role.name) &&
            role.name !== "offline_access" &&
            role.name !== "uma_authorization" &&
            !role.name.startsWith("default-roles-"),
        );

        if (rolesToRemove.length > 0) {
          await httpClient.delete(`/users/${uuid}/role-mappings/realm`, {
            data: rolesToRemove,
          });
        }

        const rolesToAdd = roleRepresentations.filter(
          (roleRepresentation) => !currentRoleNames.has(roleRepresentation.name),
        );

        if (rolesToAdd.length > 0) {
          await httpClient.post(`/users/${uuid}/role-mappings/realm`, rolesToAdd);
        }
      }

      // Return updated user
      const updatedUserResponse: AxiosResponse<KeycloakUserRepresentation> =
        await httpClient.get(`/users/${uuid}`);
      const updatedUser = updatedUserResponse.data;

      // Update the user in the database, or create if they don't exist
      const existingDbUser = await this.appUserService.update(updatedUser.id, {
        email: updatedUser.email != "" ? updatedUser.email : "",
        user_name: updatedUser.username != "" ? updatedUser.username : "",
        first_name: updatedUser.firstName != "" ? updatedUser.firstName : "",
        last_name: updatedUser.lastName != "" ? updatedUser.lastName : "",
        phone:
          updateKeycloakUserDto.phone != "" ? updateKeycloakUserDto.phone : "",
        date_of_birth: updateKeycloakUserDto.date_of_birth,
        country:
          updateKeycloakUserDto.country != ""
            ? updateKeycloakUserDto.country
            : "",
        city:
          updateKeycloakUserDto.city != "" ? updateKeycloakUserDto.city : "",
        postal_code:
          updateKeycloakUserDto.postal_code != ""
            ? updateKeycloakUserDto.postal_code
            : "",
        role:
          requestedSingleRoleCode,
        enabled: updateKeycloakUserDto.enabled,
        who_updated: who_updated,
      });

      if (!existingDbUser) {
        await this.appUserService.create({
          uuid: updatedUser.id,
          email: updatedUser.email,
          user_name: updatedUser.username,
          first_name: updatedUser.firstName,
          last_name: updatedUser.lastName,
          phone: updateKeycloakUserDto.phone,
          date_of_birth: updateKeycloakUserDto.date_of_birth,
          country: updateKeycloakUserDto.country,
          city: updateKeycloakUserDto.city,
          postal_code: updateKeycloakUserDto.postal_code,
          role:
            requestedSingleRoleCode,
          enabled: updateKeycloakUserDto.enabled,
          who_created: who_updated,
        });
        this.logger.log(
          `User not found in DB, created: ${updatedUser.username}`,
        );
      }

      if (requestedRoleCodes.length > 0) {
        await this.appUserService.setUserRoles(
          updatedUser.id,
          requestedRoleCodes,
          who_updated,
        );
      }

      this.logger.log(`User updated successfully: ${updatedUser.username}`);
    } catch (error) {
      if (error.response?.status === 404) {
        throw new NotFoundException(`User with ID ${uuid} not found`);
      }
      this.logger.error(`Failed to update user ${uuid}:`, error);
      if (error.response?.status === 409) {
        throw new BadRequestException("Username or email already exists");
      }
      throw new InternalServerErrorException("Failed to update user");
    }
  }

  /**
   * Deletes a user from Keycloak and from the database
   * @param uuid
   * @returns
   */
  async remove(uuid: string) {
    try {
      const httpClient = await this.keycloakConfig.getHttpClient();

      // Check if the user exists
      const existingUserResponse: AxiosResponse<KeycloakUserRepresentation> =
        await httpClient.get(`/users/${uuid}`);
      const existingUser = existingUserResponse.data;
      if (!existingUser) {
        throw new NotFoundException(`User with ID ${uuid} not found`);
      }

      // Delete user from Keycloak
      await httpClient.delete(`/users/${uuid}`);
      // Delete user from database
      await this.appUserService.delete(uuid);

      this.logger.log(`User deleted successfully: ${existingUser.username}`);
      return { message: "User deleted successfully", deletedUserId: uuid };
    } catch (error) {
      if (error.response?.status === 404) {
        throw new NotFoundException(`User with ID ${uuid} not found`);
      }
      this.logger.error(`Failed to delete user ${uuid}:`, error);
      throw new InternalServerErrorException("Failed to delete user");
    }
  }

  /**
   * Creates the org in keycloak and returns its ID
   * @param name
   * @returns
   */
  async signupOrg(name: string) {
    try {
      // make simple unique org name in keycloak, this name isn't used anywhere else
      const orgName =
        name.replaceAll(" ", "").slice(0, 5).toLowerCase() +
        uuidv4().replaceAll("-", "").slice(0, 10);
      const httpClient = await this.keycloakConfig.getHttpClient();
      await httpClient.post(`/organizations/`, {
        name: orgName,
        domains: [{ name: orgName }],
      });
      const orgSearch = await httpClient.get(
        `/organizations?search=${encodeURIComponent(orgName)}`,
      );
      const organizations = orgSearch.data;
      const organization = organizations.find(
        (org: any) => org.name === orgName,
      );
      return organization.id;
    } catch (error) {
      console.error(error);
      throw error;
    }
  }

  /**
   * Adds the user that is signing up to their newly created org as an admin
   * @param user
   * @param orgId
   */
  async signupUser(user: AuthenticatedUser, orgId: string) {
    try {
      const httpClient = await this.keycloakConfig.getHttpClient();
      await httpClient.post(`/organizations/${orgId}/members`, user.id);
      const role = await httpClient.get(`/roles/admin`);
      await httpClient.post(`/users/${user.id}/role-mappings/realm`, [
        role.data,
      ]);
    } catch (error) {
      console.error(error);
    }
  }
}
