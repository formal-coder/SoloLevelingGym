/* eslint-disable import/first */
/**
 * Welcome to the main entry point of the app. In this file, we'll
 * be kicking off our app.
 */
if (__DEV__) {
  require("./devtools/ReactotronConfig.ts")
}
import "./utils/gestureHandler"

import { useCallback, useEffect, useRef, useState } from "react"
import { StyleSheet, View } from "react-native"
import { useFonts } from "expo-font"
import * as Linking from "expo-linking"
import * as SplashScreen from "expo-splash-screen"
import { StatusBar } from "expo-status-bar"
import { KeyboardProvider } from "react-native-keyboard-controller"
import { initialWindowMetrics, SafeAreaProvider } from "react-native-safe-area-context"

import { initI18n } from "./i18n"
import { AppNavigator } from "./navigators/AppNavigator"
import { useNavigationPersistence } from "./navigators/navigationUtilities"
import { ThemeProvider } from "./theme/context"
import { customFontsToLoad } from "./theme/typography"
import { loadDateFnsLocale } from "./utils/formatDate"
import * as storage from "./utils/storage"
import { migrateDatabase, migrateHistoryFromMMKV } from "../src/db"
import { PlayerProvider, usePlayer } from "../src/store/PlayerContext"
import { applyThemeMode, COLORS } from "../src/theme"
// Importing this registers the gym-arrival geofence background task
// (module-scope defineTask) before we arm any region.
import GeofenceManager from "../src/utils/GeofenceManager"
import NotificationManager, { initNotifications } from "../src/utils/NotificationManager"
import SoundManager from "../src/utils/SoundManager"

SplashScreen.preventAutoHideAsync()

export const NAVIGATION_PERSISTENCE_KEY = "NAVIGATION_STATE"

// Web linking configuration
const prefix = Linking.createURL("/")
const config = {
  screens: {
    MainTabs: {
      screens: {
        Profile: "",
        Quests: "quests",
        Dungeons: "dungeons",
        Workout: "workout",
        History: "history",
      },
    },
    Stretching: "stretching",
    WeightHistory: "weight-history",
    HealthConnect: "health-connect",
    AlertModal: "alert-modal/:id?",
  },
}

function AppContent() {
  const {
    initialNavigationState,
    onNavigationStateChange,
    isRestored: isNavigationStateRestored,
  } = useNavigationPersistence(storage, NAVIGATION_PERSISTENCE_KEY)

  const [areFontsLoaded, fontLoadError] = useFonts(customFontsToLoad)
  const [isI18nInitialized, setIsI18nInitialized] = useState(false)

  const { settings, gymLocation, isLoaded, resolvedTheme } = usePlayer() as any
  const notificationsEnabled = settings?.notificationsEnabled ?? true
  const geofenceEnabled = settings?.geofenceEnabled ?? true
  const themeMode = resolvedTheme ?? (settings?.themeMode === "light" ? "light" : "dark")
  applyThemeMode(themeMode)

  useEffect(() => {
    initI18n()
      .then(() => setIsI18nInitialized(true))
      .then(() => loadDateFnsLocale())
  }, [])

  // Arm the gym geofence once state is loaded and reconcile it whenever the
  // gym location or the toggle changes.
  useEffect(() => {
    if (!isLoaded) return
    GeofenceManager.syncGymGeofence(gymLocation, geofenceEnabled).catch((e: Error) => {
      console.warn("Gym geofence sync failed:", e?.message || e)
    })
  }, [isLoaded, gymLocation, geofenceEnabled])

  const didInitRef = useRef(false)
  const prevNotificationsRef = useRef(notificationsEnabled)

  // React to the user toggling notifications on/off from the profile screen.
  useEffect(() => {
    if (prevNotificationsRef.current === notificationsEnabled) return
    prevNotificationsRef.current = notificationsEnabled

    if (notificationsEnabled) {
      NotificationManager.requestPermissions().then((hasPermission: boolean) => {
        if (hasPermission) {
          NotificationManager.scheduleAllReminders()
        }
      })
    } else {
      NotificationManager.cancelAllNotifications()
    }
  }, [notificationsEnabled])

  const isReady =
    isNavigationStateRestored && isI18nInitialized && (areFontsLoaded || !!fontLoadError)

  const onLayout = useCallback(async () => {
    if (!isReady || didInitRef.current) return
    didInitRef.current = true

    try {
      await migrateDatabase()
      await migrateHistoryFromMMKV()
    } catch (e) {
      console.error("Database migration failed:", e)
    }

    await SplashScreen.hideAsync()
    SoundManager.init()
    initNotifications()

    const hasPermission = await NotificationManager.requestPermissions()
    if (hasPermission && notificationsEnabled) {
      await NotificationManager.scheduleAllReminders()
    }
  }, [isReady, notificationsEnabled])

  if (!isReady) {
    return null
  }

  const linking = {
    prefixes: [prefix],
    config,
  }

  return (
    <ThemeProvider initialContext={themeMode === "light" ? "light" : "dark"}>
      <View style={[styles.container, { backgroundColor: COLORS.background }]} onLayout={onLayout}>
        <StatusBar style={themeMode === "light" ? "dark" : "light"} />
        <AppNavigator
          linking={linking}
          initialState={initialNavigationState}
          onStateChange={onNavigationStateChange}
        />
      </View>
    </ThemeProvider>
  )
}

/**
 * This is the root component of our app.
 */
export function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <KeyboardProvider>
        <PlayerProvider>
          <AppContent />
        </PlayerProvider>
      </KeyboardProvider>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: COLORS.background,
    flex: 1,
  },
})
