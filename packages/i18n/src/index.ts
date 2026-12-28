export {
  DEFAULT_LANGUAGE,
  LANGUAGES,
  LANGUAGE_CODES,
  isLanguageCode,
  isRtl,
  languageInfo,
  matchLanguage,
  type LanguageCode,
  type AppLanguage,
  type LanguageInfo,
} from '@sampledge/contracts';
export {
  format,
  createTranslator,
  placeholders,
  setProductName,
  type Catalog,
  type TFunction,
  type Vars,
} from './translate.js';
export { createFormatters, intlLocaleFor, type Formatters } from './format.js';
export { getRegion, installRegion, onRegionChange, personal, setRegion } from './region.js';
export { activate, getActive, msg, onLanguageChange, t, type ActiveLanguage } from './runtime.js';
export { loadCatalog, CATALOG_LANGUAGES } from './catalogs/index.js';
