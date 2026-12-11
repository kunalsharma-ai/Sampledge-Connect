import { ComplianceAccess } from './access.service.js';
import { ArchiveService } from './archive.service.js';
import { AuditChainService } from './audit-chain.service.js';
import { BackupsService } from './backups.service.js';
import {
  ComplianceController,
  EvidencePublicController,
  PlatformLegalController,
} from './compliance.controller.js';
import { ComplianceService } from './compliance.service.js';
import { EvidenceService } from './evidence.service.js';
import { LegalHoldsService } from './holds.service.js';
import { KeyVault } from './key-vault.service.js';
import { LegalRequestsService } from './legal-requests.service.js';
import { RetentionService } from './retention.service.js';

/** Security & Compliance (docs/compliance.md), registered in AppModule. */
export const COMPLIANCE_CONTROLLERS = [
  ComplianceController,
  EvidencePublicController,
  PlatformLegalController,
];
export const COMPLIANCE_PROVIDERS = [
  KeyVault,
  ComplianceAccess,
  LegalHoldsService,
  ArchiveService,
  AuditChainService,
  BackupsService,
  EvidenceService,
  RetentionService,
  LegalRequestsService,
  ComplianceService,
];
