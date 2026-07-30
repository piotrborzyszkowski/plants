export {
  getAllAreas,
  getAreaById,
  createArea,
  updateArea,
  deleteArea,
  applyRemoteAreas,
} from './areaRepository';

export {
  getAllPlants,
  getPlantById,
  getPlantsByAreaId,
  createPlant,
  updatePlant,
  deletePlant,
  applyRemotePlants,
} from './plantRepository';

export type { PlantFilters } from './plantRepository';

export {
  getStoredSession,
  saveSession,
  clearSession,
} from './authRepository';

export {
  getStoredSubscription,
  saveSubscription,
  clearSubscription,
} from './subscriptionRepository';

export {
  ensureCurrentSchema,
  resetSchemaGuardForTests,
} from './schemaVersion';

export {
  getAllLocations,
  getLocationById,
  getLocationByKind,
  createLocation,
  updateLocation,
  deleteLocation,
  getActiveLocationId,
  setActiveLocationId,
  getDefaultLocation,
  clearLocations,
  applyRemoteLocations,
} from './locationRepository';

export {
  getAllReminders,
  getRemindersByPlantId,
  getReminderById,
  createReminder,
  createReminders,
  updateReminder,
  deleteReminder,
  applyRemoteReminders,
} from './reminderRepository';

export {
  persistPhoto,
  persistPhotos,
  deletePhoto,
  isStoredPhoto,
  resetPhotoStoreForTests,
} from './photoStore';

