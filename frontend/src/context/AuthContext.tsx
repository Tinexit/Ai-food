"use client";

import React, { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { UserProfile, loginApi, signupApi, getMeApi, updateProfileApi } from "@/lib/api";

export type AgeGroup = "Child" | "Adult" | "Elderly";

interface AuthContextType {
  user: UserProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  selectedAgeGroup: AgeGroup;
  setSelectedAgeGroup: (age: AgeGroup) => void;
  login: (email: string, pass: string) => Promise<void>;
  signup: (
    email: string,
    pass: string,
    defaultAge?: AgeGroup,
    dietary?: string
  ) => Promise<void>;
  logout: () => void;
  updateProfile: (data: { default_age_group?: AgeGroup; dietary_preference?: string }) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [selectedAgeGroup, setSelectedAgeGroupState] = useState<AgeGroup>("Adult");
  const [isLoading, setIsLoading] = useState(true);

  // Sync age group to localStorage
  const setSelectedAgeGroup = (age: AgeGroup) => {
    setSelectedAgeGroupState(age);
    if (typeof window !== "undefined") {
      localStorage.setItem("food_inspector_target_age", age);
    }
  };

  // Restore session from localStorage on initial render
  useEffect(() => {
    async function loadSavedAuth() {
      if (typeof window === "undefined") {
        setIsLoading(false);
        return;
      }

      const savedToken = localStorage.getItem("food_inspector_token");
      const savedAge = localStorage.getItem("food_inspector_target_age") as AgeGroup | null;

      if (savedAge && ["Child", "Adult", "Elderly"].includes(savedAge)) {
        setSelectedAgeGroupState(savedAge);
      }

      if (savedToken) {
        try {
          const profile = await getMeApi(savedToken);
          setUser(profile);
          setToken(savedToken);
          if (profile.default_age_group) {
            setSelectedAgeGroupState(profile.default_age_group as AgeGroup);
          }
        } catch {
          // Token invalid or expired
          localStorage.removeItem("food_inspector_token");
          setToken(null);
          setUser(null);
        }
      }
      setIsLoading(false);
    }

    loadSavedAuth();
  }, []);

  const login = async (email: string, pass: string) => {
    const res = await loginApi({ email, password: pass });
    setToken(res.access_token);
    setUser(res.user);
    if (typeof window !== "undefined") {
      localStorage.setItem("food_inspector_token", res.access_token);
    }
    if (res.user.default_age_group) {
      setSelectedAgeGroup(res.user.default_age_group as AgeGroup);
    }
  };

  const signup = async (
    email: string,
    pass: string,
    defaultAge: AgeGroup = "Adult",
    dietary: string = "None"
  ) => {
    const res = await signupApi({
      email,
      password: pass,
      default_age_group: defaultAge,
      dietary_preference: dietary,
    });
    setToken(res.access_token);
    setUser(res.user);
    if (typeof window !== "undefined") {
      localStorage.setItem("food_inspector_token", res.access_token);
    }
    setSelectedAgeGroup(defaultAge);
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    if (typeof window !== "undefined") {
      localStorage.removeItem("food_inspector_token");
    }
  };

  const updateProfile = async (data: { default_age_group?: AgeGroup; dietary_preference?: string }) => {
    if (!token) return;
    const updated = await updateProfileApi(data, token);
    setUser(updated);
    if (updated.default_age_group) {
      setSelectedAgeGroup(updated.default_age_group as AgeGroup);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!token && !!user,
        isLoading,
        selectedAgeGroup,
        setSelectedAgeGroup,
        login,
        signup,
        logout,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
