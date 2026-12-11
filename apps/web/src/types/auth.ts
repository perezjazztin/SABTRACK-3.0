// Role-based access control roles and user authentication data contracts.
export type UserRole =
  | 'RESIDENT'
  | 'BARANGAY_STAFF'
  | 'BARANGAY_ADMIN';

export interface User {
  id: number;
  email: string;
  full_name: string;
  display_name?: string | null;
  role: UserRole;
  area_id?: number | null;
  area_name?: string | null;
  residential_location?: string | null;
  resident_id_num?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface SessionUserResponse {
  user: User;
  permissions: string[];
  csrf_token: string;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  full_name: string;
  area_id?: number | null;
  residential_location?: string | null;
  resident_id_num?: string | null;
  verification_token?: string | null;
}
