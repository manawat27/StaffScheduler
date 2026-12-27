import { useEffect, useMemo, useState } from "react"
import {
  Paper,
  Typography,
  Box,
  Button,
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
  Switch,
  FormControlLabel,
  IconButton,
  Tabs,
  Tab,
  Chip,
  MenuItem,
} from "@mui/material"
import SettingsIcon from "@mui/icons-material/Settings"
import EditIcon from "@mui/icons-material/Edit"
import AddIcon from "@mui/icons-material/Add"
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline"
import { toast } from "react-toastify"
import {
  getShiftTypes,
  createShiftType,
  updateShiftType,
  getPositions,
  createPosition,
  updatePosition,
  getRoles,
  getDynamicRoles,
  createDynamicRole,
  updateDynamicRole,
  deleteDynamicRole,
  getAppUsers,
  getAppUserById,
  updateAppUserRoles,
} from "../../utils/schedulingApi"
import type { ShiftType, Position } from "../../types/Scheduling"

interface AppRole {
  code: string
  description: string
  role_scope?: "FOH" | "BOH" | null
}

interface AppUser {
  uuid: string
  first_name: string
  last_name: string
  email: string
}

export default function SettingsPage() {
  const [shiftTypes, setShiftTypes] = useState<ShiftType[]>([])
  const [positions, setPositions] = useState<Position[]>([])
  const [allRoles, setAllRoles] = useState<AppRole[]>([])
  const [dynamicRoles, setDynamicRoles] = useState<AppRole[]>([])
  const [users, setUsers] = useState<AppUser[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState(0)

  // Shift type modal
  const [stOpen, setStOpen] = useState(false)
  const [editingSt, setEditingSt] = useState<ShiftType | null>(null)
  const [stForm, setStForm] = useState({
    name: "",
    start_time: "06:00",
    end_time: "14:00",
    is_active: true,
  })

  // Position modal
  const [posOpen, setPosOpen] = useState(false)
  const [editingPos, setEditingPos] = useState<Position | null>(null)
  const [posForm, setPosForm] = useState({
    name: "",
    description: "",
    is_active: true,
  })

  // Dynamic role modal
  const [roleOpen, setRoleOpen] = useState(false)
  const [editingRole, setEditingRole] = useState<AppRole | null>(null)
  const [roleForm, setRoleForm] = useState({
    code: "",
    description: "",
    role_scope: "FOH" as "FOH" | "BOH",
  })

  // User-role assignment
  const [selectedUserUuid, setSelectedUserUuid] = useState("")
  const [selectedUserRoles, setSelectedUserRoles] = useState<string[]>([])
  const [loadingUserRoles, setLoadingUserRoles] = useState(false)
  const [savingUserRoles, setSavingUserRoles] = useState(false)

  useEffect(() => {
    loadData()
  }, [])

  const roleOptions = useMemo(
    () => allRoles.sort((a, b) => a.description.localeCompare(b.description)),
    [allRoles],
  )

  async function loadData() {
    try {
      const [st, pos, roles, dynamic, appUsers] = await Promise.all([
        getShiftTypes(),
        getPositions(),
        getRoles(),
        getDynamicRoles(),
        getAppUsers(),
      ])
      setShiftTypes(st)
      setPositions(pos)
      setAllRoles(roles)
      setDynamicRoles(dynamic)
      setUsers(appUsers)
    } catch {
      toast.error("Failed to load settings")
    } finally {
      setLoading(false)
    }
  }

  async function refreshRoles() {
    const [roles, dynamic] = await Promise.all([getRoles(), getDynamicRoles()])
    setAllRoles(roles)
    setDynamicRoles(dynamic)
  }

  // ─── Shift Types ──────────────────────
  function openCreateSt() {
    setEditingSt(null)
    setStForm({
      name: "",
      start_time: "06:00",
      end_time: "14:00",
      is_active: true,
    })
    setStOpen(true)
  }

  function openEditSt(st: ShiftType) {
    setEditingSt(st)
    setStForm({
      name: st.name,
      start_time: st.start_time.substring(0, 5),
      end_time: st.end_time.substring(0, 5),
      is_active: st.is_active,
    })
    setStOpen(true)
  }

  async function handleSaveSt() {
    try {
      if (editingSt) {
        const updated = await updateShiftType(editingSt.id, stForm)
        setShiftTypes((prev) =>
          prev.map((s) => (s.id === editingSt.id ? updated : s)),
        )
        toast.success("Shift type updated")
      } else {
        const created = await createShiftType(stForm)
        setShiftTypes((prev) => [...prev, created])
        toast.success("Shift type created")
      }
      setStOpen(false)
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to save shift type")
    }
  }

  // ─── Positions ──────────────────────
  function openCreatePos() {
    setEditingPos(null)
    setPosForm({ name: "", description: "", is_active: true })
    setPosOpen(true)
  }

  function openEditPos(pos: Position) {
    setEditingPos(pos)
    setPosForm({
      name: pos.name,
      description: pos.description || "",
      is_active: pos.is_active,
    })
    setPosOpen(true)
  }

  async function handleSavePos() {
    try {
      if (editingPos) {
        const updated = await updatePosition(editingPos.id, posForm)
        setPositions((prev) =>
          prev.map((p) => (p.id === editingPos.id ? updated : p)),
        )
        toast.success("Position updated")
      } else {
        const created = await createPosition(posForm)
        setPositions((prev) => [...prev, created])
        toast.success("Position created")
      }
      setPosOpen(false)
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to save position")
    }
  }

  // ─── Dynamic Roles ───────────────────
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
        toast.success("Dynamic role updated")
      } else {
        await createDynamicRole({
          code: roleForm.code,
          description: roleForm.description,
          role_scope: roleForm.role_scope,
        })
        toast.success("Dynamic role created")
      }
      await refreshRoles()
      setRoleOpen(false)
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to save role")
    }
  }

  async function handleDeleteRole(code: string) {
    const confirmed = window.confirm(
      `Delete dynamic role '${code}'? This cannot be undone.`,
    )
    if (!confirmed) return

    try {
      await deleteDynamicRole(code)
      toast.success("Dynamic role deleted")
      await refreshRoles()
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to delete role")
    }
  }

  // ─── User Role Assignment ────────────
  async function loadSelectedUserRoles(uuid: string) {
    if (!uuid) {
      setSelectedUserRoles([])
      return
    }

    setLoadingUserRoles(true)
    try {
      const user = await getAppUserById(uuid)
      const codes = (user.role_assignments || []).map(
        (assignment: any) => assignment.role_code,
      )
      if (codes.length > 0) {
        setSelectedUserRoles(codes)
      } else if (user.role?.code) {
        setSelectedUserRoles([user.role.code])
      } else {
        setSelectedUserRoles([])
      }
    } catch (err: any) {
      setSelectedUserRoles([])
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
    if (selectedUserRoles.length === 0) {
      toast.error("Please select at least one role")
      return
    }

    setSavingUserRoles(true)
    try {
      await updateAppUserRoles(selectedUserUuid, selectedUserRoles)
      toast.success("User roles updated")
      await loadSelectedUserRoles(selectedUserUuid)
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to update user roles")
    } finally {
      setSavingUserRoles(false)
    }
  }

  if (loading) {
    return (
      <Box className="flex justify-center items-center h-64">
        <CircularProgress />
      </Box>
    )
  }

  return (
    <div>
      <Box className="flex items-center gap-2 mb-4 sm:mb-6">
        <SettingsIcon color="primary" fontSize="large" />
        <Typography variant="h5" className="font-bold text-lg sm:text-2xl">
          Settings
        </Typography>
      </Box>

      <Tabs value={tab} onChange={(_, v) => setTab(v)} className="mb-4">
        <Tab label={`Shift Types (${shiftTypes.length})`} />
        <Tab label={`Positions (${positions.length})`} />
        <Tab label={`Roles (${dynamicRoles.length})`} />
      </Tabs>

      {tab === 0 && (
        <>
          <Box className="flex justify-end mb-3">
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={openCreateSt}
            >
              New Shift Type
            </Button>
          </Box>
          <TableContainer component={Paper}>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>
                    <strong>Name</strong>
                  </TableCell>
                  <TableCell>
                    <strong>Start Time</strong>
                  </TableCell>
                  <TableCell>
                    <strong>End Time</strong>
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
                {shiftTypes.map((st) => (
                  <TableRow key={st.id}>
                    <TableCell>{st.name}</TableCell>
                    <TableCell>{st.start_time.substring(0, 5)}</TableCell>
                    <TableCell>{st.end_time.substring(0, 5)}</TableCell>
                    <TableCell>
                      <Chip
                        label={st.is_active ? "Active" : "Inactive"}
                        size="small"
                        color={st.is_active ? "success" : "default"}
                        variant="outlined"
                      />
                    </TableCell>
                    <TableCell align="right">
                      <IconButton size="small" onClick={() => openEditSt(st)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
                {shiftTypes.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} align="center">
                      No shift types configured
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}

      {tab === 1 && (
        <>
          <Box className="flex justify-end mb-3">
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={openCreatePos}
            >
              New Position
            </Button>
          </Box>
          <TableContainer component={Paper}>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>
                    <strong>Name</strong>
                  </TableCell>
                  <TableCell>
                    <strong>Description</strong>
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
                {positions.map((pos) => (
                  <TableRow key={pos.id}>
                    <TableCell>{pos.name}</TableCell>
                    <TableCell>{pos.description || "—"}</TableCell>
                    <TableCell>
                      <Chip
                        label={pos.is_active ? "Active" : "Inactive"}
                        size="small"
                        color={pos.is_active ? "success" : "default"}
                        variant="outlined"
                      />
                    </TableCell>
                    <TableCell align="right">
                      <IconButton size="small" onClick={() => openEditPos(pos)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
                {positions.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} align="center">
                      No positions configured
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}

      {tab === 2 && (
        <Box className="space-y-6">
          <Paper className="p-4">
            <Box className="flex justify-between items-center mb-3">
              <Typography variant="h6">Dynamic FOH/BOH Roles</Typography>
              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={openCreateRole}
              >
                New Dynamic Role
              </Button>
            </Box>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>
                      <strong>Code</strong>
                    </TableCell>
                    <TableCell>
                      <strong>Description</strong>
                    </TableCell>
                    <TableCell>
                      <strong>Scope</strong>
                    </TableCell>
                    <TableCell align="right">
                      <strong>Actions</strong>
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {dynamicRoles.map((role) => (
                    <TableRow key={role.code}>
                      <TableCell>{role.code}</TableCell>
                      <TableCell>{role.description}</TableCell>
                      <TableCell>{role.role_scope || "—"}</TableCell>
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
                  {dynamicRoles.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} align="center">
                        No dynamic roles configured
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>

          <Paper className="p-4">
            <Typography variant="h6" className="mb-3">
              Assign Roles to User
            </Typography>
            <Box className="grid gap-3 md:grid-cols-2">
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
                label="Roles"
                value={selectedUserRoles}
                SelectProps={{ multiple: true }}
                onChange={(e) =>
                  setSelectedUserRoles(
                    typeof e.target.value === "string"
                      ? e.target.value.split(",")
                      : e.target.value,
                  )
                }
                disabled={!selectedUserUuid || loadingUserRoles}
              >
                {roleOptions.map((role) => (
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
                  !selectedUserUuid || savingUserRoles || loadingUserRoles
                }
                onClick={handleSaveUserRoles}
              >
                {savingUserRoles ? "Saving..." : "Save User Roles"}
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

      <Dialog
        open={stOpen}
        onClose={() => setStOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          {editingSt ? "Edit Shift Type" : "Create Shift Type"}
        </DialogTitle>
        <DialogContent>
          <TextField
            label="Name"
            fullWidth
            margin="normal"
            value={stForm.name}
            onChange={(e) => setStForm((f) => ({ ...f, name: e.target.value }))}
          />
          <TextField
            label="Start Time"
            type="time"
            fullWidth
            margin="normal"
            value={stForm.start_time}
            onChange={(e) =>
              setStForm((f) => ({ ...f, start_time: e.target.value }))
            }
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            label="End Time"
            type="time"
            fullWidth
            margin="normal"
            value={stForm.end_time}
            onChange={(e) =>
              setStForm((f) => ({ ...f, end_time: e.target.value }))
            }
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <FormControlLabel
            control={
              <Switch
                checked={stForm.is_active}
                onChange={(e) =>
                  setStForm((f) => ({ ...f, is_active: e.target.checked }))
                }
              />
            }
            label="Active"
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setStOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSaveSt}>
            {editingSt ? "Update" : "Create"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={posOpen}
        onClose={() => setPosOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>
          {editingPos ? "Edit Position" : "Create Position"}
        </DialogTitle>
        <DialogContent>
          <TextField
            label="Name"
            fullWidth
            margin="normal"
            value={posForm.name}
            onChange={(e) =>
              setPosForm((f) => ({ ...f, name: e.target.value }))
            }
          />
          <TextField
            label="Description"
            fullWidth
            margin="normal"
            multiline
            rows={2}
            value={posForm.description}
            onChange={(e) =>
              setPosForm((f) => ({ ...f, description: e.target.value }))
            }
          />
          <FormControlLabel
            control={
              <Switch
                checked={posForm.is_active}
                onChange={(e) =>
                  setPosForm((f) => ({
                    ...f,
                    is_active: e.target.checked,
                  }))
                }
              />
            }
            label="Active"
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPosOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSavePos}>
            {editingPos ? "Update" : "Create"}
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
          {editingRole ? "Edit Dynamic Role" : "Create Dynamic Role"}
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
            label="Description"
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
