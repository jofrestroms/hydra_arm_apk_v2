import { Injectable } from '@angular/core';

const SECURITY_URL = 'https://hydra-arm-security.onrender.com/api';
const AUTH_URL = `${SECURITY_URL}/auth`;

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  tokenType?: string;
  expiresIn?: number;
  role?: string;
  run?: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {

  getAccessToken(): string | null {
    return localStorage.getItem('hydra_token');
  }

  getRefreshToken(): string | null {
    return localStorage.getItem('hydra_refresh');
  }

  getAuthHeaders(): Record<string, string> {
    const token = this.getAccessToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  setTokens(tokens: AuthTokens): void {
    if (!tokens?.accessToken) return;
    localStorage.setItem('hydra_token', tokens.accessToken);
    if (tokens.refreshToken) {
      localStorage.setItem('hydra_refresh', tokens.refreshToken);
    }
  }

  clearTokens(): void {
    localStorage.removeItem('hydra_token');
    localStorage.removeItem('hydra_refresh');
  }

  async loginPaciente(run: string, password: string): Promise<AuthTokens | null> {
    return this.login(`${AUTH_URL}/login-paciente`, { run, password });
  }

  async loginFamiliar(run: string, password: string): Promise<AuthTokens | null> {
    return this.login(`${AUTH_URL}/login-familiar`, { run, password });
  }

  async refrescarToken(): Promise<boolean> {
    const refreshToken = this.getRefreshToken();
    if (!refreshToken) return false;

    try {
      const res = await fetch(`${AUTH_URL}/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken })
      });
      if (!res.ok) return false;
      const data = await res.json();
      if (!data?.accessToken) return false;
      this.setTokens(data);
      return true;
    } catch {
      return false;
    }
  }

  private async login(url: string, body: Record<string, string>): Promise<AuthTokens | null> {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (!data?.accessToken) return null;
      this.setTokens(data);
      return data;
    } catch {
      return null;
    }
  }
}
