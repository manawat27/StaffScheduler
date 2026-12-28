import { useEffect, useMemo, useState, type ChangeEvent } from "react"
import {
  Paper,
  Typography,
  Box,
  Button,
  Chip,
  CircularProgress,
  Alert,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  MenuItem,
  Slider,
  Switch,
  FormControlLabel,
  IconButton,
  Tabs,
  Tab,
  TablePagination,
} from "@mui/material"
import PeopleIcon from "@mui/icons-material/People"
import EditIcon from "@mui/icons-material/Edit"
import AddIcon from "@mui/icons-material/Add"
import PersonAddIcon from "@mui/icons-material/PersonAdd"
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline"
import { toast } from "react-toastify"
import {
  getStaffProfiles,
  getActivePositions,
  getAppUsers,
  createStaffProfile,
  updateStaffProfile,
  getAllTimeOffRequests,
  reviewTimeOff,
  getRoles,
  inviteUser,
  createDynamicRole,
  deleteDynamicRole,
  getAppUserById,
  getDynamicRoles,
  updateAppUserRoles,
  updateDynamicRole,
} from "../../utils/schedulingApi"
import type {
  StaffProfile,
  Position,
  TimeOffRequest,
} from "../../types/Scheduling"
import KeycloakService from "../../auth/keycloakService"
import { AppRoles } from "../../types/AppRoles"

interface AppUser {
  uuid: string
  first_name: string
  last_name: string
  email: string
  user_name: string
  enabled: boolean
}

interface AppRole {
  code: string
  description: string
  role_type?: "MAIN" | "SUB"
  role_scope?: "FOH" | "BOH" | null
}

const primaryRoleCodes = new Set([
  "admin",
  "foh",
  "boh",
  "foh_manager",
  "boh_manager",
])

function getPrimaryScope(roleCode: string): "FOH" | "BOH" | null {
  if (roleCode === "foh" || roleCode === "foh_manager") return "FOH"
  if (roleCode === "boh" || roleCode === "boh_manager") return "BOH"
  return null
}

export default function StaffManagementPage() {
  const [profiles, setProfiles] = useState<StaffProfile[]>([])
  const [users, setUsers] = useState<AppUser[]>([])
  const [positions, setPositions] = useState<Position[]>([])
  const [timeOff, setTimeOff] = useState<TimeOffRequest[]>([])
  const [allRoles, setAllRoles] = useState<AppRole[]>([])
  const [dynamicRoles, setDynamicRoles] = useState<AppRole[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [tab, setTab] = useState(0)

  const [modalOpen, setModalOpen] = useState(false)
  const [editingProfile, setEditingProfile] = useState<StaffProfile | null>(
    null,
  )
  const [form, setForm] = useState({
    user_uuid: "",
    position_id: "",
    priority: 5,
    max_hours_per_week: 40,
    max_consecutive_days: 5,
    is_active: true,
  })

  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteRoles, setInviteRoles] = useState<
    { code: string; description: string }[]
  >([])
  const [inviteForm, setInviteForm] = useState({
    email: "",
    user_name: "",
    first_name: "",
    last_name: "",
    roles: [] as string[],
    phone: "",
  })
  const [inviting, setInviting] = useState(false)

  const [roleOpen, setRoleOpen] = useState(false)
  const [editingRole, setEditingRole] = useState<AppRole | null>(null)
  const [roleForm, setRoleForm] = useState({
    code: "",
    description: "",
    role_scope: "FOH" as "FOH" | "BOH",
  })
  const [selectedUserUuid, setSelectedUserUuid] = useState("")
  const [selectedPrimaryRole, setSelectedPrimaryRole] = useState("")
  const [selectedSubRoles, setSelectedSubRoles] = useState<string[]>([])
  const [loadingUserRoles, setLoadingUserRoles] = useState(false)
  const [savingUserRoles, setSavingUserRoles] = useState(false)
  const [roleSearch, setRoleSearch] = useState("")
  const [roleScopeFilter, setRoleScopeFilter] = useState<"ALL" | "FOH" | "BOH">(
    "ALL",
  )
  const [rolePage, setRolePage] = useState(0)
  const [roleRowsPerPage, setRoleRowsPerPage] = useState(5)
  const [profileSearch, setProfileSearch] = useState("")
  const [profileStatusFilter, setProfileStatusFilter] = useState<
    "ALL" | "ACTIVE" | "INACTIVE"
  >("ALL")
  const [profilePage, setProfilePage] = useState(0)
  const [profileRowsPerPage, setProfileRowsPerPage] = useState(5)
  const [timeOffSearch, setTimeOffSearch] = useState("")
  const [timeOffStatusFilter, setTimeOffStatusFilter] = useState<
    "ALL" | "pending" | "approved" | "denied"
  >("ALL")
  const [timeOffPage, setTimeOffPage] = useState(0)
  const [timeOffRowsPerPage, setTimeOffRowsPerPage] = useState(5)

  const userRoles = KeycloakService.getUserInfo()?.roles || []
  const canApproveTimeOff = AppRoles.TimeOffApproverRoles.some((r) =>
    userRoles.includes(r),
  )

  useEffect(() => {
    loadData()
  }, [])

  const primaryRoles = useMemo(
    () =>
      allRoles
        .filter((r) => primaryRoleCodes.has(r.code))
        .sort((a, b) => a.description.localeCompare(b.description)),
    [allRoles],
  )

  const subRoles = useMemo(
    () =>
      allRoles
        .filter((r) => r.role_type === "SUB")
        .sort((a, b) => a.description.localeCompare(b.description)),
    [allRoles],
  )

  const filteredSubRoles = useMemo(() => {
    const scope = getPrimaryScope(selectedPrimaryRole)
    if (!scope) return []
    return subRoles.filter((r) => r.role_scope === scope)
  }, [selectedPrimaryRole, subRoles])

  const filteredRoles = useMemo(() => {
    const searchTerm = roleSearch.trim().toLowerCase()
    return allRoles.filter((role) => {
      const matchesSearch =
        searchTerm.length === 0 ||
        role.description.toLowerCase().includes(searchTerm) ||
        role.code.toLowerCase().includes(searchTerm)
      const matchesScope =
        roleScopeFilter === "ALL" || role.role_scope === roleScopeFilter
      return matchesSearch && matchesScope
    })
  }, [allRoles, roleSearch, roleScopeFilter])

  const paginatedRoles = useMemo(() => {
    const start = rolePage * roleRowsPerPage
    return filteredRoles.slice(start, start + roleRowsPerPage)
  }, [filteredRoles, rolePage, roleRowsPerPage])

  const filteredProfiles = useMemo(() => {
    const search = profileSearch.trim().toLowerCase()
    return profiles.filter((profile) => {
      const name = getUserName(profile.user_uuid).toLowerCase()
      const position = profile.position?.name?.toLowerCase() || ""
      const matchesSearch =
        search.length === 0 ||
        name.includes(search) ||
        position.includes(search)
      const matchesStatus =
        profileStatusFilter === "ALL" ||
        (profileStatusFilter === "ACTIVE" && profile.is_active) ||
        (profileStatusFilter === "INACTIVE" && !profile.is_active)
      return matchesSearch && matchesStatus
    })
  }, [profiles, profileSearch, profileStatusFilter, users])

  const paginatedProfiles = useMemo(() => {
    const start = profilePage * profileRowsPerPage
    return filteredProfiles.slice(start, start + profileRowsPerPage)
  }, [filteredProfiles, profilePage, profileRowsPerPage])

  const filteredTimeOff = useMemo(() => {
    const search = timeOffSearch.trim().toLowerCase()
    return timeOff.filter((request) => {
      const staffName = getUserName(
        request.staff_profile?.user_uuid || "",
      ).toLowerCase()
      const reason = (request.reason || "").toLowerCase()
      const matchesSearch =
        search.length === 0 ||
        staffName.includes(search) ||
        reason.includes(search)
      const matchesStatus =
        timeOffStatusFilter === "ALL" ||
        request.status === timeOffStatusFilter
      return matchesSearch && matchesStatus
    })
  }, [timeOff, timeOffSearch, timeOffStatusFilter, users])

  const paginatedTimeOff = useMemo(() => {
    const start = timeOffPage * timeOffRowsPerPage
    return filteredTimeOff.slice(start, start + timeOffRowsPerPage)
  }, [filteredTimeOff, timeOffPage, timeOffRowsPerPage])

  useEffect(() => {
    setRolePage(0)
  }, [roleSearch, roleScopeFilter])

  useEffect(() => {
    setProfilePage(0)
  }, [profileSearch, profileStatusFilter])

  useEffect(() => {
    setTimeOffPage(0)
  }, [timeOffSearch, timeOffStatusFilter])

  async function loadData() {
    try {
      const [p, u, pos, to, roles, dynamic] = await Promise.all([
        getStaffProfiles(),
        getAppUsers(),
        getActivePositions(),
        getAllTimeOffRequests(),
        getRoles(),
        getDynamicRoles(),
      ])
      setProfiles(p)
      setUsers(u)
      setPositions(pos)
      setTimeOff(to)
      setAllRoles(roles)
      setDynamicRoles(dynamic)
      setInviteRoles(roles)
    } catch {
      setError("Failed to load staff data")
    } finally {
      setLoading(false)
    }
  }

  async function refreshRoleData() {
    const [roles, dynamic, pos] = await Promise.all([
      getRoles(),
      getDynamicRoles(),
      getActivePositions(),
    ])
    setAllRoles(roles)
    setDynamicRoles(dynamic)
    setInviteRoles(roles)
    setPositions(pos)
  }

  const profiledUserUuids = new Set(profiles.map((p) => p.user_uuid))
  const unprofiledUsers = users.filter((u) => !profiledUserUuids.has(u.uuid))

  function openCreateModal(userUuid?: string) {
    setEditingProfile(null)
    setForm({
      user_uuid: userUuid || "",
      position_id: "",
      priority: 5,
      max_hours_per_week: 40,
      max_consecutive_days: 5,
      is_active: true,
    })
    setModalOpen(true)
  }

  function openEditModal(profile: StaffProfile) {
    setEditingProfile(profile)
    setForm({
      user_uuid: profile.user_uuid,
      position_id: profile.position_id || "",
      priority: profile.priority,
      max_hours_per_week: profile.max_hours_per_week,
      max_consecutive_days: profile.max_consecutive_days,
      is_active: profile.is_active,
    })
    setModalOpen(true)
  }

  async function handleSave() {
    try {
      if (editingProfile) {
        await updateStaffProfile(editingProfile.id, {
          position_id: form.position_id || undefined,
          priority: form.priority,
          max_hours_per_week: form.max_hours_per_week,
          max_consecutive_days: form.max_consecutive_days,
          is_active: form.is_active,
        })
        toast.success("Staff profile updated")
      } else {
        if (!form.user_uuid) {
          toast.error("Please select a user")
          return
        }
        await createStaffProfile({
          user_uuid: form.user_uuid,
          position_id: form.position_id || undefined,
          priority: form.priority,
          max_hours_per_week: form.max_hours_per_week,
          max_consecutive_days: form.max_consecutive_days,
          is_active: form.is_active,
        })
        toast.success("Staff profile created")
      }
      setModalOpen(false)
      await loadData()
    } catch (err: any) {
      toast.error(
        err?.response?.data?.message || "Failed to save staff profile",
      )
    }
  }

  function getUserName(uuid: string) {
    const u = users.find((u) => u.uuid === uuid)
    return u ? `${u.first_name} ${u.last_name}` : uuid
  }

  async function handleReviewTimeOff(
    id: string,
    status: "approved" | "denied",
  ) {
    try {
      await reviewTimeOff(id, status)
      toast.success(`Time-off ${status}`)
      setTimeOff((prev) =>
        prev.map((t) => (t.id === id ? { ...t, status } : t)),
      )
    } catch {
      toast.error("Failed to review time-off request")
    }
  }

  async function openInviteModal() {
    setInviteForm({
      email: "",
      user_name: "",
      first_name: "",
      last_name: "",
      roles: [],
      phone: "",
    })
    setInviteOpen(true)
  }

  async function handleInvite() {
    if (
      !inviteForm.email ||
      !inviteForm.first_name ||
      !inviteForm.last_name ||
      inviteForm.roles.length === 0
    ) {
      toast.error("Please fill in all required fields")
      return
    }
    const userName = inviteForm.user_name || inviteForm.email.split("@")[0]
    setInviting(true)
    try {
      await inviteUser({
        email: inviteForm.email,
        user_name: userName,
        first_name: inviteForm.first_name,
        last_name: inviteForm.last_name,
        roles: inviteForm.roles,
        phone: inviteForm.phone || undefined,
      })
      toast.success(`Invitation sent to ${inviteForm.email}`)
      setInviteOpen(false)
      await loadData()
    } catch (err: any) {
      const msg = err?.response?.data?.message || "Failed to invite user"
      toast.error(msg)
    } finally {
      setInviting(false)
    }
  }

  function openCreateRole() {
    setEditingRole(null)
    setRoleForm({
      code: "",
      description: "",
      role_scope: "FOH",
    })
    setRoleOpen(true)
  }

  function openEditRole(role: AppRole) {
    setEditingRole(role)
    setRoleForm({
      code: role.code,
      description: role.description,
      role_scope: role.role_scope === "BOH" ? "BOH" : "FOH",
    })
    setRoleOpen(true)
  }

  async function handleSaveRole() {
    if (!roleForm.code || !roleForm.description) {
      toast.error("Code and description are required")
      return
    }
    try {
      if (editingRole) {
        await updateDynamicRole(editingRole.code, {
          description: roleForm.description,
          role_scope: roleForm.role_scope,
        })
        toast.success("Role/position updated")
      } else {
        await createDynamicRole({
          code: roleForm.code,
          description: roleForm.description,
          role_scope: roleForm.role_scope,
        })
        toast.success("Role/position created")
      }
      await refreshRoleData()
      setRoleOpen(false)
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to save role")
    }
  }

  async function handleDeleteRole(code: string) {
    const confirmed = window.confirm(
      `Delete role/position '${code}'? This cannot be undone.`,
    )
    if (!confirmed) return
    try {
      await deleteDynamicRole(code)
      toast.success("Role/position deleted")
      await refreshRoleData()
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to delete role")
    }
  }

  async function loadSelectedUserRoles(uuid: string) {
    if (!uuid) {
      setSelectedPrimaryRole("")
      setSelectedSubRoles([])
      return
    }
    setLoadingUserRoles(true)
    try {
      const user = await getAppUserById(uuid)
      const codes = (user.role_assignments || []).map(
        (assignment: any) => assignment.role_code,
      )
      const primary = codes.find((code: string) => primaryRoleCodes.has(code))
      const subs = codes.filter((code: string) => !primaryRoleCodes.has(code))
      setSelectedPrimaryRole(primary || "")
      setSelectedSubRoles(subs)
    } catch (err: any) {
      setSelectedPrimaryRole("")
      setSelectedSubRoles([])
      toast.error(err?.response?.data?.message || "Failed to load user roles")
    } finally {
      setLoadingUserRoles(false)
    }
  }

  async function handleSaveUserRoles() {
    if (!selectedUserUuid) {
      toast.error("Please select a user")
      return
    }
    if (!selectedPrimaryRole) {
      toast.error("Please select exactly one primary role")
      return
    }
    const payloadRoles = [selectedPrimaryRole, ...selectedSubRoles]
    setSavingUserRoles(true)
    try {
      await updateAppUserRoles(selectedUserUuid, payloadRoles)
      toast.success("User roles updated")
      await loadSelectedUserRoles(selectedUserUuid)
      await loadData()
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to update user roles")
    } finally {
      setSavingUserRoles(false)
    }
  }

  function handleRoleRowsPerPageChange(event: ChangeEvent<HTMLInputElement>) {
    setRoleRowsPerPage(parseInt(event.target.value, 10))
    setRolePage(0)
  }

  function handleProfileRowsPerPageChange(event: ChangeEvent<HTMLInputElement>) {
    setProfileRowsPerPage(parseInt(event.target.value, 10))
    setProfilePage(0)
  }

  function handleTimeOffRowsPerPageChange(event: ChangeEvent<HTMLInputElement>) {
    setTimeOffRowsPerPage(parseInt(event.target.value, 10))
    setTimeOffPage(0)
  }

  if (loading) {
    return (
      <Box className="flex justify-center items-center h-64">
        <CircularProgress />
      </Box>
    )
  }

  const pendingTimeOff = timeOff.filter((t) => t.status === "pending")

  return (
    <div>
      <Box className="flex items-center gap-2 mb-4 sm:mb-6">
        <PeopleIcon color="primary" fontSize="large" />
        <Typography variant="h5" className="font-bold text-lg sm:text-2xl">
          Staff Management
        </Typography>
        <Box sx={{ flexGrow: 1 }} />
        <Button
          variant="contained"
          startIcon={<PersonAddIcon />}
          onClick={openInviteModal}
        >
          Invite User
        </Button>
      </Box>

      {error && (
        <Alert severity="error" className="mb-4">
          {error}
        </Alert>
      )}

      <Tabs value={tab} onChange={(_, v) => setTab(v)} className="mb-4">
        <Tab label={`Staff Profiles (${profiles.length})`} />
        <Tab label={`Roles & Positions (${dynamicRoles.length})`} />
        <Tab
          label={`Time-Off Requests${pendingTimeOff.length > 0 ? ` (${pendingTimeOff.length} pending)` : ""}`}
        />
      </Tabs>

      {tab === 0 && (
        <>
          {unprofiledUsers.length > 0 && (
            <Alert severity="info" className="mb-4">
              {unprofiledUsers.length} user(s) without a staff profile.
              <Button
                size="small"
                className="ml-2"
                onClick={() => openCreateModal()}
              >
                Create Profile
              </Button>
            </Alert>
          )}

          <Box className="flex justify-end mb-3">
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={() => openCreateModal()}
              disabled={unprofiledUsers.length === 0}
            >
              New Staff Profile
            </Button>
          </Box>

          <Box className="grid gap-3 md:grid-cols-2 mb-3">
            <TextField
              label="Filter by name or position"
              value={profileSearch}
              onChange={(e) => setProfileSearch(e.target.value)}
              size="small"
            />
            <TextField
              select
              label="Status"
              value={profileStatusFilter}
              onChange={(e) =>
                setProfileStatusFilter(
                  e.target.value as "ALL" | "ACTIVE" | "INACTIVE",
                )
              }
              size="small"
            >
              <MenuItem value="ALL">All</MenuItem>
              <MenuItem value="ACTIVE">Active</MenuItem>
              <MenuItem value="INACTIVE">Inactive</MenuItem>
            </TextField>
          </Box>

          <TableContainer component={Paper}>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>
                    <strong>Name</strong>
                  </TableCell>
                  <TableCell>
                    <strong>Position</strong>
                  </TableCell>
                  <TableCell>
                    <strong>Priority</strong>
                  </TableCell>
                  <TableCell>
                    <strong>Max Hrs/Wk</strong>
                  </TableCell>
                  <TableCell>
                    <strong>Max Days</strong>
                  </TableCell>
                  <TableCell>
                    <strong>Status</strong>
                  </TableCell>
                  <TableCell align="right">
                    <strong>Actions</strong>
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {paginatedProfiles.map((profile) => (
                  <TableRow key={profile.id}>
                    <TableCell>{getUserName(profile.user_uuid)}</TableCell>
                    <TableCell>{profile.position?.name || "—"}</TableCell>
                    <TableCell>
                      <Chip
                        label={profile.priority}
                        size="small"
                        color={profile.priority >= 7 ? "success" : "default"}
                      />
                    </TableCell>
                    <TableCell>{profile.max_hours_per_week}</TableCell>
                    <TableCell>{profile.max_consecutive_days}</TableCell>
                    <TableCell>
                      <Chip
                        label={profile.is_active ? "Active" : "Inactive"}
                        size="small"
                        color={profile.is_active ? "success" : "default"}
                        variant="outlined"
                      />
                    </TableCell>
                    <TableCell align="right">
                      <IconButton
                        size="small"
                        onClick={() => openEditModal(profile)}
                      >
                        <EditIcon fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
                {filteredProfiles.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} align="center">
                      No staff profiles match this filter
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
          <TablePagination
            component="div"
            count={filteredProfiles.length}
            page={profilePage}
            onPageChange={(_, newPage) => setProfilePage(newPage)}
            rowsPerPage={profileRowsPerPage}
            onRowsPerPageChange={handleProfileRowsPerPageChange}
            rowsPerPageOptions={[5, 10, 25, 50]}
          />
        </>
      )}

      {tab === 1 && (
        <Box className="space-y-6">
          <Paper className="p-4">
            <Box className="flex justify-between items-center mb-3">
              <Typography variant="h6">FOH/BOH Roles & Positions</Typography>
              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={openCreateRole}
              >
                New Role/Position
              </Button>
            </Box>
            <Box className="grid gap-3 md:grid-cols-2 mb-3">
              <TextField
                label="Filter by name or code"
                value={roleSearch}
                onChange={(e) => setRoleSearch(e.target.value)}
                size="small"
              />
              <TextField
                select
                label="Scope"
                value={roleScopeFilter}
                onChange={(e) =>
                  setRoleScopeFilter(e.target.value as "ALL" | "FOH" | "BOH")
                }
                size="small"
              >
                <MenuItem value="ALL">All</MenuItem>
                <MenuItem value="FOH">FOH</MenuItem>
                <MenuItem value="BOH">BOH</MenuItem>
              </TextField>
            </Box>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>
                      <strong>Name</strong>
                    </TableCell>
                    <TableCell>
                      <strong>Scope</strong>
                    </TableCell>
                    <TableCell>
                      <strong>Code</strong>
                    </TableCell>
                    <TableCell align="right">
                      <strong>Actions</strong>
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {paginatedRoles.map((role) => (
                    <TableRow key={role.code}>
                      <TableCell>{role.description}</TableCell>
                      <TableCell>{role.role_scope || "—"}</TableCell>
                      <TableCell>{role.code}</TableCell>
                      <TableCell align="right">
                        <IconButton
                          size="small"
                          onClick={() => openEditRole(role)}
                        >
                          <EditIcon fontSize="small" />
                        </IconButton>
                        <IconButton
                          size="small"
                          color="error"
                          onClick={() => handleDeleteRole(role.code)}
                        >
                          <DeleteOutlineIcon fontSize="small" />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  ))}
                  {filteredRoles.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} align="center">
                        No roles/positions match this filter
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
            <TablePagination
              component="div"
              count={filteredRoles.length}
              page={rolePage}
              onPageChange={(_, newPage) => setRolePage(newPage)}
              rowsPerPage={roleRowsPerPage}
              onRowsPerPageChange={handleRoleRowsPerPageChange}
              rowsPerPageOptions={[5, 10, 25, 50]}
            />
          </Paper>

          <Paper className="p-4">
            <Typography variant="h6" className="mb-3">
              Assign User Primary Role + Sub-roles
            </Typography>
            <Box className="grid gap-3 md:grid-cols-3">
              <TextField
                select
                label="User"
                value={selectedUserUuid}
                onChange={(e) => {
                  const uuid = e.target.value
                  setSelectedUserUuid(uuid)
                  void loadSelectedUserRoles(uuid)
                }}
              >
                {users
                  .sort((a, b) =>
                    `${a.first_name} ${a.last_name}`.localeCompare(
                      `${b.first_name} ${b.last_name}`,
                    ),
                  )
                  .map((u) => (
                    <MenuItem key={u.uuid} value={u.uuid}>
                      {u.first_name} {u.last_name} ({u.email})
                    </MenuItem>
                  ))}
              </TextField>

              <TextField
                select
                label="Primary Role"
                value={selectedPrimaryRole}
                onChange={(e) => {
                  const primaryRoleCode = e.target.value
                  setSelectedPrimaryRole(primaryRoleCode)
                  const scope = getPrimaryScope(primaryRoleCode)
                  if (scope) {
                    setSelectedSubRoles((current) =>
                      current.filter((subRoleCode) => {
                        const role = subRoles.find(
                          (r) => r.code === subRoleCode,
                        )
                        return role?.role_scope === scope
                      }),
                    )
                  } else {
                    setSelectedSubRoles([])
                  }
                }}
                disabled={!selectedUserUuid || loadingUserRoles}
              >
                {primaryRoles.map((role) => (
                  <MenuItem key={role.code} value={role.code}>
                    {role.description} ({role.code})
                  </MenuItem>
                ))}
              </TextField>

              <TextField
                select
                label="Sub-roles / Positions"
                value={selectedSubRoles}
                SelectProps={{ multiple: true }}
                onChange={(e) =>
                  setSelectedSubRoles(
                    typeof e.target.value === "string"
                      ? e.target.value.split(",")
                      : e.target.value,
                  )
                }
                disabled={
                  !selectedUserUuid || !selectedPrimaryRole || loadingUserRoles
                }
                helperText={
                  selectedPrimaryRole
                    ? `Only ${getPrimaryScope(selectedPrimaryRole) || ""} sub-roles are selectable`
                    : "Select primary role first"
                }
              >
                {filteredSubRoles.map((role) => (
                  <MenuItem key={role.code} value={role.code}>
                    {role.description} ({role.code})
                  </MenuItem>
                ))}
              </TextField>
            </Box>
            <Box className="mt-3 flex justify-end">
              <Button
                variant="contained"
                disabled={
                  !selectedUserUuid ||
                  !selectedPrimaryRole ||
                  savingUserRoles ||
                  loadingUserRoles
                }
                onClick={handleSaveUserRoles}
              >
                {savingUserRoles ? "Saving..." : "Save User Role Setup"}
              </Button>
            </Box>
            {loadingUserRoles && (
              <Alert severity="info" className="mt-3">
                Loading user roles...
              </Alert>
            )}
          </Paper>
        </Box>
      )}

      {tab === 2 && (
        <>
          <Box className="grid gap-3 md:grid-cols-2 mb-3">
            <TextField
              label="Filter by staff or reason"
              value={timeOffSearch}
              onChange={(e) => setTimeOffSearch(e.target.value)}
              size="small"
            />
            <TextField
              select
              label="Status"
              value={timeOffStatusFilter}
              onChange={(e) =>
                setTimeOffStatusFilter(
                  e.target.value as
                    | "ALL"
                    | "pending"
                    | "approved"
                    | "denied",
                )
              }
              size="small"
            >
              <MenuItem value="ALL">All</MenuItem>
              <MenuItem value="pending">Pending</MenuItem>
              <MenuItem value="approved">Approved</MenuItem>
              <MenuItem value="denied">Denied</MenuItem>
            </TextField>
          </Box>
          <TableContainer component={Paper}>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>
                    <strong>Staff</strong>
                  </TableCell>
                  <TableCell>
                    <strong>Dates</strong>
                  </TableCell>
                  <TableCell>
                    <strong>Reason</strong>
                  </TableCell>
                  <TableCell>
                    <strong>Status</strong>
                  </TableCell>
                  <TableCell align="right">
                    <strong>Actions</strong>
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
              {paginatedTimeOff.map((req) => (
                <TableRow key={req.id}>
                  <TableCell>
                    {getUserName(req.staff_profile?.user_uuid || "")}
                  </TableCell>
                  <TableCell>
                    {new Date(
                      req.start_date + "T00:00:00",
                    ).toLocaleDateString()}{" "}
                    –{" "}
                    {new Date(req.end_date + "T00:00:00").toLocaleDateString()}
                  </TableCell>
                  <TableCell>{req.reason || "—"}</TableCell>
                  <TableCell>
                    <Chip
                      label={
                        req.status.charAt(0).toUpperCase() + req.status.slice(1)
                      }
                      size="small"
                      color={
                        req.status === "approved"
                          ? "success"
                          : req.status === "denied"
                            ? "error"
                            : "warning"
                      }
                      variant="outlined"
                    />
                  </TableCell>
                  <TableCell align="right">
                    {req.status === "pending" && canApproveTimeOff && (
                      <Box className="flex gap-1 justify-end">
                        <Button
                          size="small"
                          color="success"
                          variant="outlined"
                          onClick={() =>
                            handleReviewTimeOff(req.id, "approved")
                          }
                        >
                          Approve
                        </Button>
                        <Button
                          size="small"
                          color="error"
                          variant="outlined"
                          onClick={() => handleReviewTimeOff(req.id, "denied")}
                        >
                          Deny
                        </Button>
                      </Box>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {filteredTimeOff.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} align="center">
                    No time-off requests match this filter
                  </TableCell>
                </TableRow>
              )}
              </TableBody>
            </Table>
          </TableContainer>
          <TablePagination
            component="div"
            count={filteredTimeOff.length}
            page={timeOffPage}
            onPageChange={(_, newPage) => setTimeOffPage(newPage)}
            rowsPerPage={timeOffRowsPerPage}
            onRowsPerPageChange={handleTimeOffRowsPerPageChange}
            rowsPerPageOptions={[5, 10, 25, 50]}
          />
        </>
      )}

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          {editingProfile ? "Edit Staff Profile" : "Create Staff Profile"}
        </DialogTitle>
        <DialogContent className="space-y-4 pt-2">
          {!editingProfile && (
            <TextField
              select
              label="User"
              fullWidth
              margin="normal"
              value={form.user_uuid}
              onChange={(e) =>
                setForm((f) => ({ ...f, user_uuid: e.target.value }))
              }
            >
              {unprofiledUsers.map((u) => (
                <MenuItem key={u.uuid} value={u.uuid}>
                  {u.first_name} {u.last_name} ({u.email})
                </MenuItem>
              ))}
            </TextField>
          )}

          <TextField
            select
            label="Position"
            fullWidth
            margin="normal"
            value={form.position_id}
            onChange={(e) =>
              setForm((f) => ({ ...f, position_id: e.target.value }))
            }
          >
            <MenuItem value="">None</MenuItem>
            {positions.map((pos) => (
              <MenuItem key={pos.id} value={pos.id}>
                {pos.name}
              </MenuItem>
            ))}
          </TextField>

          <Box className="mt-4">
            <Typography gutterBottom>Priority: {form.priority}</Typography>
            <Slider
              value={form.priority}
              onChange={(_, v) =>
                setForm((f) => ({ ...f, priority: v as number }))
              }
              min={1}
              max={10}
              step={1}
              marks
              valueLabelDisplay="auto"
            />
          </Box>

          <TextField
            label="Max Hours/Week"
            type="number"
            fullWidth
            margin="normal"
            value={form.max_hours_per_week}
            onChange={(e) =>
              setForm((f) => ({
                ...f,
                max_hours_per_week: parseInt(e.target.value) || 0,
              }))
            }
            slotProps={{ htmlInput: { min: 1, max: 168 } }}
          />

          <TextField
            label="Max Consecutive Days"
            type="number"
            fullWidth
            margin="normal"
            value={form.max_consecutive_days}
            onChange={(e) =>
              setForm((f) => ({
                ...f,
                max_consecutive_days: parseInt(e.target.value) || 0,
              }))
            }
            slotProps={{ htmlInput: { min: 1, max: 14 } }}
          />

          <FormControlLabel
            control={
              <Switch
                checked={form.is_active}
                onChange={(e) =>
                  setForm((f) => ({ ...f, is_active: e.target.checked }))
                }
              />
            }
            label="Active"
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setModalOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSave}>
            {editingProfile ? "Update" : "Create"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Invite User</DialogTitle>
        <DialogContent className="space-y-4 pt-2">
          <TextField
            label="Email"
            type="email"
            fullWidth
            margin="normal"
            required
            value={inviteForm.email}
            onChange={(e) => {
              const email = e.target.value
              setInviteForm((f) => ({
                ...f,
                email,
                user_name: f.user_name || "",
              }))
            }}
            onBlur={() => {
              if (inviteForm.email && !inviteForm.user_name) {
                setInviteForm((f) => ({
                  ...f,
                  user_name: f.email.split("@")[0],
                }))
              }
            }}
          />
          <TextField
            label="First Name"
            fullWidth
            margin="normal"
            required
            value={inviteForm.first_name}
            onChange={(e) =>
              setInviteForm((f) => ({ ...f, first_name: e.target.value }))
            }
          />
          <TextField
            label="Last Name"
            fullWidth
            margin="normal"
            required
            value={inviteForm.last_name}
            onChange={(e) =>
              setInviteForm((f) => ({ ...f, last_name: e.target.value }))
            }
          />
          <TextField
            label="Username"
            fullWidth
            margin="normal"
            required
            value={inviteForm.user_name}
            onChange={(e) =>
              setInviteForm((f) => ({ ...f, user_name: e.target.value }))
            }
            helperText="Auto-filled from email, but can be changed"
          />
          <TextField
            select
            label="Role"
            helperText="Select one or more roles"
            fullWidth
            margin="normal"
            required
            value={inviteForm.roles}
            SelectProps={{ multiple: true }}
            onChange={(e) =>
              setInviteForm((f) => ({
                ...f,
                roles:
                  typeof e.target.value === "string"
                    ? e.target.value.split(",")
                    : e.target.value,
              }))
            }
          >
            {inviteRoles.map((r) => (
              <MenuItem key={r.code} value={r.code}>
                {r.description}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label="Phone (optional)"
            fullWidth
            margin="normal"
            value={inviteForm.phone}
            onChange={(e) =>
              setInviteForm((f) => ({ ...f, phone: e.target.value }))
            }
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setInviteOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleInvite}
            disabled={inviting}
          >
            {inviting ? "Sending…" : "Send Invite"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={roleOpen}
        onClose={() => setRoleOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          {editingRole ? "Edit Role/Position" : "Create Role/Position"}
        </DialogTitle>
        <DialogContent>
          <TextField
            label="Code"
            fullWidth
            margin="normal"
            value={roleForm.code}
            disabled={!!editingRole}
            onChange={(e) =>
              setRoleForm((f) => ({ ...f, code: e.target.value }))
            }
            helperText="Lowercase code, e.g. prep_cook"
          />
          <TextField
            label="Display Name"
            fullWidth
            margin="normal"
            value={roleForm.description}
            onChange={(e) =>
              setRoleForm((f) => ({ ...f, description: e.target.value }))
            }
          />
          <TextField
            select
            label="Scope"
            fullWidth
            margin="normal"
            value={roleForm.role_scope}
            onChange={(e) =>
              setRoleForm((f) => ({
                ...f,
                role_scope: e.target.value as "FOH" | "BOH",
              }))
            }
          >
            <MenuItem value="FOH">FOH</MenuItem>
            <MenuItem value="BOH">BOH</MenuItem>
          </TextField>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRoleOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSaveRole}>
            {editingRole ? "Update" : "Create"}
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  )
}
