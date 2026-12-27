import { Grid } from "@mui/system"
import { useEffect, useState } from "react"
import KeycloakService from "../auth/keycloakService"
import Button from "@mui/material/Button"
import EditIcon from "@mui/icons-material/Edit"
import { AppUser } from "../types/AppUser"
import Stack from "@mui/material/Stack"
import Accordion from "@mui/material/Accordion"
import AccordionSummary from "@mui/material/AccordionSummary"
import AccordionDetails from "@mui/material/AccordionDetails"
import ExpandMoreIcon from "@mui/icons-material/ExpandMore"
import EditUserInfo from "../components/EditUserInfo"
import AvailabilityPage from "./AvailabilityPage"
import Typography from "@mui/material/Typography"

export default function AccountPage() {
  const [userInfo, setUserInfo] = useState<AppUser | null>(null)
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [editField, setEditField] = useState<string | null>(null)

  const handleEditClose = (updatedFields?: Partial<AppUser>) => {
    if (updatedFields && userInfo) {
      setUserInfo({ ...userInfo, ...updatedFields })
    }
    setIsEditOpen(false)
  }

  useEffect(() => {
    const userInfo = KeycloakService.getUserInfo()
    if (userInfo) {
      setUserInfo(userInfo)
    }
  }, [])

  const editUserInfo = (field: string) => {
    if (field == "edit-personal-info") {
      setEditField("Personal Information")
    }
    setIsEditOpen(true)
  }

  return (
    <>
      <div className="p-6">
        {isEditOpen && (
          <EditUserInfo
            editField={editField ?? ""}
            userInfo={userInfo}
            onClose={handleEditClose}
          />
        )}
        <h1 className="text-3xl font-bold mb-4">My Profile</h1>
        <div className="mb-4 space-y-6">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex flex-col">
            <Grid container spacing={2}>
              <Grid size={2}>{/* place profile photo component here */}</Grid>
              <Grid size={10}>
                <Stack spacing={1}>
                  <div className="font-semibold">
                    {userInfo?.firstName} {userInfo?.lastName}
                  </div>
                  <div className="text-xs font-medium">
                    {userInfo?.roles
                      ?.map((r) => r.charAt(0).toUpperCase() + r.slice(1))
                      .join(", ")}
                  </div>
                  <div className="text-xs font-medium">City, Country</div>
                </Stack>
              </Grid>
            </Grid>
          </div>
        </div>
        <div className="mb-8">
          <AvailabilityPage />
        </div>
        <div className="mb-4">
          <Accordion
            disableGutters
            elevation={0}
            className="border border-slate-200 rounded-lg overflow-hidden"
          >
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <div className="flex-1 flex items-center justify-between pr-2">
                <Typography variant="h6" className="font-semibold">
                  Personal Information
                </Typography>
                <Button
                  id="edit-personal-info"
                  variant="text"
                  size="small"
                  onClick={(event) => {
                    event.stopPropagation()
                    editUserInfo("edit-personal-info")
                  }}
                >
                  Edit
                  <EditIcon fontSize="small" />
                </Button>
              </div>
            </AccordionSummary>
            <AccordionDetails>
              <Grid container spacing={2} className="mb-7">
                <Grid size={3}>
                  <div className="text-sm text-gray-600">First Name</div>
                  <div className="text-base font-medium">
                    {userInfo?.firstName}
                  </div>
                </Grid>
                <Grid size={3}>
                  <div className="text-sm text-gray-600">Last Name</div>
                  <div className="text-base font-medium">
                    {userInfo?.lastName}
                  </div>
                </Grid>
                <Grid size={3}>
                  <div className="text-sm text-gray-600">
                    Date of Birth (YYYY-MM-DD)
                  </div>
                  <div className="text-base font-medium">
                    {userInfo?.dateOfBirth}
                  </div>
                </Grid>
              </Grid>

              <Grid container spacing={2}>
                <Grid size={3}>
                  <div className="text-sm text-gray-600">Email Address</div>
                  <div className="text-base font-medium">{userInfo?.email}</div>
                </Grid>
                <Grid size={3}>
                  <div className="text-sm text-gray-600">Phone Number</div>
                  <div className="text-base font-medium">{userInfo?.phone}</div>
                </Grid>
                <Grid size={3}>
                  <div className="text-sm text-gray-600">User Role</div>
                  <div className="text-base font-medium">
                    {userInfo?.roles
                      ?.map((r) => r.charAt(0).toUpperCase() + r.slice(1))
                      .join(", ")}
                  </div>
                </Grid>
              </Grid>
            </AccordionDetails>
          </Accordion>
        </div>
      </div>
    </>
  )
}
