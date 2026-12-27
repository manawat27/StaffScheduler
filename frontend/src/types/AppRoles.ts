export class AppRoles {
  static Admin = "admin"
  static Foh = "foh"
  static Boh = "boh"
  static FohManager = "foh_manager"
  static BohManager = "boh_manager"

  static Host = "host"
  static Server = "server"
  static Expo = "expo"
  static Bartender = "bartender"

  static ManagementRoles = [
    AppRoles.Admin,
    AppRoles.FohManager,
    AppRoles.BohManager,
  ]

  static TimeOffApproverRoles = [
    AppRoles.Admin,
    AppRoles.FohManager,
    AppRoles.BohManager,
  ]
}
