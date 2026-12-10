/**
 * API client for the FoodSense / NutriLens backend.
 *
 * There is deliberately no simulated fallback here. If the API is offline or
 * rejects a photo, the caller gets a typed ApiError and the UI shows an honest
 * error with a retry action.
 */

import type { Language } from "./translations";

export type AgeGroup = "Child" | "Adult" | "Elderly";
export type QualityClass = "Fresh" | "Rotten" | "Uncertain";
export type PlateVerdict = "Safe" | "Caution" | "Unsafe";
export type RiskLevel = "warning" | "caution" | "safe";
export type ExplanationMethod = "gradcam" | "occlusion" | "none";

export interface NutritionData {
  calories_kcal: number;
  protein_g: number;
  carbohydrates_g: number;
  fat_g: number;
  fiber_g: number;
  sugar_g: number;
  sodium_mg: number;
  saturated_fat_g: number;
  available: boolean;
  source: string;
  per: string;
  allergens: string;
  regional_origin: string;
  local_produce_tip: string;
  local_produce_tip_hi: string;
  fssai_note: string;
  fssai_note_hi: string;
}

export interface HealthRisk {
  level: RiskLevel;
  title: string;
  description: string;
  title_hi: string;
  description_hi: string;
  nutrient?: string | null;
  value?: number | null;
  threshold?: number | null;
}

export interface ImageQuality {
  blur_score: number;
  brightness: number;
  saturation: number;
  acceptable: boolean;
  warning: string | null;
}

export interface InspectedItem {
  item_id: number;
  label: string;
  label_localized: string;
  label_hi: string;
  label_confidence: number;
  label_source: "segmentation" | "classifier" | "fallback";
  quality_class: QualityClass;
  is_fresh: boolean;
  is_uncertain: boolean;
  confidence: number;
  quality_score: number;
  quality_grade: "A" | "B" | "C" | "?";
  health_score: number;
  health_status: string;
  health_status_hi: string;
  bbox: number[];
  mask_polygon: number[][];
  nutrition: NutritionData;
  health_risks: HealthRisk[];
  gradcam_base64: string;
  explanation: string;
  explanation_hi: string;
}

export interface InspectionResult {
  status: "ok" | "uncertain";
  plate_verdict: PlateVerdict;
  verdict_summary: string;
  verdict_summary_hi: string;
  message: string;
  message_hi: string;
  total_items_detected: number;
  fresh_items_count: number;
  rotten_items_count: number;
  uncertain_items_count: number;
  items: InspectedItem[];
  target_age_group: AgeGroup;
  language: Language;
  image_width: number;
  image_height: number;
  image_quality: ImageQuality;
  segmentation_fallback: boolean;
  stage1_classes: string[];
  explanation_method: ExplanationMethod;
  model_version: string;
  processing_ms: number;
  disclaimer: string;
  disclaimer_hi: string;

  // Backward-compatible aliases.
  food_name: string;
  food_name_localized: string;
  is_fresh: boolean;
  quality_label: string;
  quality_score: number;
  confidence: number;
  health_score: number;
  health_status: string;
  freshness_explanation: string;
  nutrition: NutritionData;
  health_risks: HealthRisk[];
  gradcam_heatmap_base64: string;
}

export interface UserProfile {
  id: number;
  email: string;
  default_age_group: AgeGroup;
  dietary_preference: string;
  created_at?: string | null;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: UserProfile;
}

export interface ScanHistoryItem {
  id: number;
  user_id?: number | null;
  image_url?: string | null;
  food_name: string;
  target_age_group: string;
  quality_result: string;
  quality_score: number;
  calories: number;
  portion_multiplier: number;
  timestamp: string;
  details_json?: string | null;
}

export interface BackendHealth {
  status: "ok" | "degraded";
  app_version: string;
  stage1_loaded: boolean;
  stage2_loaded: boolean;
  stage2_mode: string;
  gradcam_available: boolean;
  explanation_method?: "gradcam" | "occlusion" | "none";
  onnx_providers: string[];
  onnx_threads: number;
}

export const BACKEND_URL = (
  process.env.NEXT_PUBLIC_BACKEND_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://127.0.0.1:8000"
).replace(/\/+$/, "");

export class ApiError extends Error {
  readonly code: string;
  readonly messageHi: string;
  readonly retryable: boolean;
  readonly details?: Record<string, unknown>;
  readonly status: number;

  constructor(
    code: string,
    message: string,
    messageHi: string,
    options: {
      retryable?: boolean;
      details?: Record<string, unknown>;
      status?: number;
    } = {}
  ) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.messageHi = messageHi;
    this.retryable = options.retryable ?? true;
    this.details = options.details;
    this.status = options.status ?? 0;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function parseApiError(response: Response): Promise<ApiError> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // ignore non-JSON bodies
  }
  const body = isRecord(payload) ? payload : {};

  let message = "The request failed. Please try again.";
  if (typeof body.message === "string" && body.message.trim()) {
    message = body.message;
  } else if (typeof body.detail === "string" && body.detail.trim()) {
    message = body.detail;
  } else if (Array.isArray(body.detail) && body.detail.length > 0) {
    const first = body.detail[0];
    if (isRecord(first) && typeof first.msg === "string") {
      message = `Invalid request: ${first.msg}`;
    }
  } else if (response.status === 401) {
    message = "Your session expired. Please sign in again.";
  } else if (response.status >= 500) {
    message = "The backend hit an error. Please try again.";
  }

  const messageHi =
    typeof body.message_hi === "string" && body.message_hi.trim()
      ? body.message_hi
      : message;
  const code =
    typeof body.code === "string" && body.code.trim()
      ? body.code
      : response.status === 401
      ? "unauthorized"
      : "http_error";

  return new ApiError(code, message, messageHi, {
    retryable: typeof body.retryable === "boolean" ? body.retryable : false,
    details: isRecord(body.details) ? body.details : undefined,
    status: response.status,
  });
}

async function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  timeoutMs = 15000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new ApiError(
        "timeout",
        "The backend did not respond in time. Please try again.",
        "बैकएंड ने समय पर जवाब नहीं दिया। दोबारा प्रयास करें।",
        { retryable: true }
      );
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Run the two-stage inspection. `signal` lets the UI cancel a long CPU request.
 */
export async function inspectFoodImage(
  file: File | Blob,
  language: Language = "en",
  targetAgeGroup: AgeGroup = "Adult",
  token?: string | null,
  signal?: AbortSignal
): Promise<InspectionResult> {
  const formData = new FormData();
  const filename =
    file instanceof File && file.name ? file.name : "food-photo.jpg";
  formData.append("file", file, filename);

  const query = new URLSearchParams({
    lang: language,
    target_age_group: targetAgeGroup,
  });

  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${BACKEND_URL}/api/predict?${query.toString()}`, {
      method: "POST",
      body: formData,
      headers,
      signal,
    });
  } catch (error) {
    if (signal?.aborted) {
      throw new ApiError(
        "cancelled",
        "The inspection was cancelled.",
        "जांच रद्द की गई।",
        { retryable: true }
      );
    }
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      "network_error",
      `Cannot reach the backend at ${BACKEND_URL}. Start the FastAPI server and retry.`,
      `बैकएंड ${BACKEND_URL} पर उपलब्ध नहीं है। FastAPI सर्वर शुरू करें और दोबारा कोशिश करें।`,
      { retryable: true, details: { backend_url: BACKEND_URL } }
    );
  }

  if (!response.ok) {
    throw await parseApiError(response);
  }

  return (await response.json()) as InspectionResult;
}

export const analyzeFoodImage = inspectFoodImage;

export async function getBackendHealth(
  signal?: AbortSignal
): Promise<BackendHealth> {
  let response: Response;
  try {
    response = await fetch(`${BACKEND_URL}/health`, { signal });
  } catch {
    throw new ApiError(
      "network_error",
      `Cannot reach the backend at ${BACKEND_URL}.`,
      `बैकएंड ${BACKEND_URL} पर उपलब्ध नहीं है।`,
      { retryable: true }
    );
  }
  if (!response.ok) throw await parseApiError(response);
  return (await response.json()) as BackendHealth;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export async function signupApi(data: {
  email: string;
  password: string;
  default_age_group?: AgeGroup;
  dietary_preference?: string;
}): Promise<AuthResponse> {
  const response = await fetchWithTimeout(`${BACKEND_URL}/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) throw await parseApiError(response);
  return (await response.json()) as AuthResponse;
}

export async function loginApi(data: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const response = await fetchWithTimeout(`${BACKEND_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) throw await parseApiError(response);
  return (await response.json()) as AuthResponse;
}

export async function getMeApi(token: string): Promise<UserProfile> {
  const response = await fetchWithTimeout(`${BACKEND_URL}/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw await parseApiError(response);
  return (await response.json()) as UserProfile;
}

export async function updateProfileApi(
  data: { default_age_group?: AgeGroup; dietary_preference?: string },
  token: string
): Promise<UserProfile> {
  const response = await fetchWithTimeout(`${BACKEND_URL}/auth/profile`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(data),
  });
  if (!response.ok) throw await parseApiError(response);
  return (await response.json()) as UserProfile;
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

export async function getScanHistoryApi(
  token?: string | null,
  limit = 20
): Promise<ScanHistoryItem[]> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetchWithTimeout(
    `${BACKEND_URL}/api/scans?limit=${limit}`,
    { headers }
  );
  if (!response.ok) throw await parseApiError(response);
  return (await response.json()) as ScanHistoryItem[];
}

export async function deleteScanHistoryApi(
  scanId: number,
  token: string
): Promise<void> {
  const response = await fetchWithTimeout(
    `${BACKEND_URL}/api/scans/${scanId}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!response.ok) throw await parseApiError(response);
}
