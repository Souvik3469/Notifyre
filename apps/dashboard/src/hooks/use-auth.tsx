import { createContext, useContext, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useMe, ME_QUERY_KEY } from './use-me'
import { useLogin } from './use-login'
import { useSignup } from './use-signup'
import { useLogout } from './use-logout'
import { useSwitchProject } from './use-switch-project'
import type { AuthUser, CurrentProjectResult, LoginInput, SignupInput } from '@/lib/api-types'

interface AuthContextValue {
  user: AuthUser | null
  project: CurrentProjectResult | null
  projects: CurrentProjectResult[]
  isLoading: boolean
  login: (input: LoginInput) => Promise<AuthUser>
  signup: (input: SignupInput) => Promise<AuthUser>
  logout: () => Promise<void>
  switchProject: (projectId: string) => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const meQuery = useMe()
  const loginMutation = useLogin()
  const signupMutation = useSignup()
  const logoutMutation = useLogout()
  const switchProjectMutation = useSwitchProject()

  async function login(input: LoginInput): Promise<AuthUser> {
    const user = await loginMutation.mutateAsync(input)
    await queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY })
    return user
  }

  async function signup(input: SignupInput): Promise<AuthUser> {
    const user = await signupMutation.mutateAsync(input)
    await queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY })
    return user
  }

  async function logout(): Promise<void> {
    await logoutMutation.mutateAsync()
    queryClient.clear()
  }

  async function switchProject(projectId: string): Promise<void> {
    await switchProjectMutation.mutateAsync({ projectId })
  }

  return (
    <AuthContext.Provider
      value={{
        user: meQuery.data?.user ?? null,
        project: meQuery.data?.project ?? null,
        projects: meQuery.data?.projects ?? [],
        isLoading: meQuery.isLoading,
        login,
        signup,
        logout,
        switchProject,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider')
  return ctx
}
