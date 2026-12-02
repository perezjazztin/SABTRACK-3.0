// Supported Philippine identity document types and verification response structures.
export type SupportedIdType =
  | 'PHILIPPINE_NATIONAL_ID'
  | 'DRIVERS_LICENSE'
  | 'PASSPORT'
  | 'UMID';

export interface ExtractedIdData {
  full_name: string;
  dob?: string | null;
  age?: number | null;
  address?: string | null;
  id_number_masked: string;
  id_type: SupportedIdType;
  detected_id_type?: string | null;
  detected_id_label?: string | null;
}

export interface ScanIdResponse {
  temp_verification_id: string;
  extracted_data: ExtractedIdData;
  message: string;
  limitations_notice?: string;
}

export interface VerifyFaceResponse {
  verification_token: string;
  match_score: number;
  status: 'VERIFIED' | 'REJECTED';
  message: string;
  details?: string;
  captured_images_count?: number;
  limitations_notice?: string;
}
