import { useEffect, useState } from "react"
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Paper,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material"
import SettingsIcon from "@mui/icons-material/Settings"
import EditIcon from "@mui/icons-material/Edit"
import AddIcon from "@mui/icons-material/Add"
import { toast } from "react-toastify"
import {
  createShiftType,
  getShiftTypes,
  updateShiftType,
} from "../../utils/schedulingApi"
import type { ShiftType } from "../../types/Scheduling"

export default function SettingsPage() {
  const [shiftTypes, setShiftTypes] = useState<ShiftType[]>([])
  const [loading, setLoading] = useState(true)

  const [stOpen, setStOpen] = useState(false)
  const [editingSt, setEditingSt] = useState<ShiftType | null>(null)
  const [stForm, setStForm] = useState({
    name: "",
    start_time: "06:00",
    end_time: "14:00",
    is_active: true,
  })

  useEffect(() => {
    loadData()
  }, [])

  async function loadData() {
    try {
      const st = await getShiftTypes()
      setShiftTypes(st)
    } catch {
      toast.error("Failed to load settings")
    } finally {
      setLoading(false)
    }
  }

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

      <Box className="flex justify-between items-center mb-3">
        <Typography variant="h6">Shift Types</Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openCreateSt}>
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
            onChange={(e) => setStForm((f) => ({ ...f, end_time: e.target.value }))}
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
    </div>
  )
}
