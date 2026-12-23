// Navigation through the auth screens with the real expo-router stack.
import React from 'react'
import {Alert, AlertButton, Text, TouchableOpacity} from 'react-native'
import {Stack, useRouter} from 'expo-router'
import {act, fireEvent, renderRouter, screen, waitFor} from 'expo-router/testing-library'
import LoginScreen from '../../../app/auth/login'
import RegisterScreen from '../../../app/auth/register'
import ForgotPasswordScreen from '../../../app/auth/forgot-password'

const mockLogin = jest.fn()
const mockRegister = jest.fn()

jest.mock('react-i18next', () => ({
  useTranslation: () => ({t: (key: string) => key}),
}))

jest.mock('../../../contexts/AuthContext', () => ({
  ...jest.requireActual('../../../contexts/AuthContext'),
  useAuth: () => ({login: mockLogin, register: mockRegister, resendVerificationEmail: jest.fn()}),
}))

jest.mock('lucide-react-native', () => ({
  LogIn: () => null,
  MailWarning: () => null,
  UserPlus: () => null,
}))

jest.mock('../../../lib/environment', () => ({
  environmentManager: {getApiUrl: () => 'https://api.test'},
}))

function ProfileScreen() {
  const router = useRouter()
  return (
    <>
      <TouchableOpacity onPress={() => router.push('/auth/login')}>
        <Text>Log in from profile</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => router.push('/auth/register')}>
        <Text>Register from profile</Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => router.push({pathname: '/auth/login', params: {returnTo: '/signal'}})}
      >
        <Text>Log in to report a signal</Text>
      </TouchableOpacity>
    </>
  )
}

function SignalScreen() {
  return <Text>New signal</Text>
}

/** Opens the app on the profile screen, then presses `start` there. */
async function renderFrom(start: string) {
  await renderRouter({
    _layout: () => <Stack />,
    index: ProfileScreen,
    signal: SignalScreen,
    'auth/login': LoginScreen,
    'auth/register': RegisterScreen,
    'auth/forgot-password': ForgotPasswordScreen,
  })
  await fireEvent.press(screen.getByText(start))
}

async function renderApp() {
  await renderFrom('Log in from profile')
  expect(screen).toHavePathname('/auth/login')
}

/** Fills in the register form, submits it and presses "Log in" in the confirmation. */
async function registerAndConfirm() {
  await fireEvent.changeText(screen.getByLabelText('auth.name'), 'Ivan')
  await fireEvent.changeText(screen.getByLabelText('auth.email'), 'ivan@abv.bg')
  await fireEvent.changeText(screen.getByLabelText('auth.password'), 'Secret1!')
  await fireEvent.changeText(screen.getByLabelText('auth.confirmPassword'), 'Secret1!')
  await fireEvent.press(screen.getByRole('button', {name: 'auth.register'}))
  const [, , buttons] = (Alert.alert as jest.Mock).mock.calls[0] as [string, string, AlertButton[]]
  await act(async () => buttons[0].onPress!())
}

async function logIn() {
  await fireEvent.changeText(screen.getByLabelText('auth.email'), 'ivan@abv.bg')
  await fireEvent.changeText(screen.getByLabelText('auth.password'), 'Secret1!')
  await fireEvent.press(screen.getByRole('button', {name: 'auth.login'}))
}

describe('auth navigation', () => {
  let alertSpy: jest.SpyInstance

  beforeEach(() => {
    jest.clearAllMocks()
    mockLogin.mockResolvedValue(undefined)
    mockRegister.mockResolvedValue(undefined)
    global.fetch = jest.fn().mockResolvedValue({ok: true, json: async () => ({})}) as never
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {})
  })

  afterEach(() => {
    alertSpy.mockRestore()
  })

  it('returns to where the user started after logging in', async () => {
    await renderApp()

    await logIn()

    await waitFor(() => expect(screen).toHavePathname('/'))
  })

  it('returns to the login screen from registration', async () => {
    await renderApp()
    await fireEvent.press(screen.getByRole('button', {name: 'auth.register'}))
    expect(screen).toHavePathname('/auth/register')

    await fireEvent.press(screen.getByRole('button', {name: 'auth.login'}))

    expect(screen).toHavePathname('/auth/login')
  })

  it('returns to where the user started after registering and logging in', async () => {
    await renderApp()
    await fireEvent.press(screen.getByRole('button', {name: 'auth.register'}))
    await registerAndConfirm()
    expect(screen).toHavePathname('/auth/login')

    await logIn()

    await waitFor(() => expect(mockLogin).toHaveBeenCalled())
    await waitFor(() => expect(screen).toHavePathname('/'))
  })

  it('returns to where the user started after resetting the password and logging in', async () => {
    await renderApp()
    await fireEvent.press(screen.getByRole('button', {name: 'auth.forgotPassword'}))
    await fireEvent.changeText(screen.getByLabelText('auth.email'), 'ivan@abv.bg')
    await fireEvent.press(screen.getByRole('button', {name: 'auth.forgotPassword'}))
    await fireEvent.press(screen.getByRole('button', {name: 'auth.login'}))
    expect(screen).toHavePathname('/auth/login')

    await logIn()

    await waitFor(() => expect(mockLogin).toHaveBeenCalled())
    await waitFor(() => expect(screen).toHavePathname('/'))
  })

  it('keeps where the user was going after registering and logging in', async () => {
    await renderFrom('Log in to report a signal')
    await fireEvent.press(screen.getByRole('button', {name: 'auth.register'}))
    await registerAndConfirm()
    expect(screen).toHavePathname('/auth/login')

    await logIn()

    await waitFor(() => expect(screen).toHavePathname('/signal'))
  })

  it('opens the login screen after registering from the profile', async () => {
    await renderFrom('Register from profile')
    await registerAndConfirm()
    expect(screen).toHavePathname('/auth/login')

    await logIn()

    await waitFor(() => expect(screen).toHavePathname('/'))
  })

  it('opens the login screen from a registration started on the profile', async () => {
    await renderFrom('Register from profile')

    await fireEvent.press(screen.getByRole('button', {name: 'auth.login'}))

    expect(screen).toHavePathname('/auth/login')
  })
})
