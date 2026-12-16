import { StorageJobs } from './storage-jobs.js';
import { StorageQuotaService } from './storage-quota.service.js';
import {
  AdminStorageController,
  MyStorageController,
  PlatformStorageController,
  StorageExportController,
} from './storage.controller.js';
import { StorageService } from './storage.service.js';

/** Storage quotas and Manage storage (docs/storage-quotas.md), registered in AppModule. */
export const STORAGE_CONTROLLERS = [
  MyStorageController,
  StorageExportController,
  AdminStorageController,
  PlatformStorageController,
];
export const STORAGE_PROVIDERS = [StorageQuotaService, StorageService, StorageJobs];
