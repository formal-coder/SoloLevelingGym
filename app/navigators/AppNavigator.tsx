import { useCallback, useEffect } from "react"
import * as Notifications from "expo-notifications"
import { NavigationContainer, NavigationProp, useNavigation } from "@react-navigation/native"
import { createNativeStackNavigator } from "@react-navigation/native-stack"

import Config from "@/config"
import { AlertModalScreen } from "@/screens/AlertModalScreen"
import { ErrorBoundary } from "@/screens/ErrorScreen/ErrorBoundary"
import { useAppTheme } from "@/theme/context"

import { MainTabNavigator } from "./MainTabNavigator"
import type { AppStackParamList, MainTabParamList, NavigationProps } from "./navigationTypes"
import { navigationRef, useBackButtonHandler } from "./navigationUtilities"
import Overlays from "../../src/components/navigation/Overlays"
import HealthConnectScreen from "../../src/screens/HealthConnectScreen"
import StretchingScreen from "../../src/screens/StretchingScreen"
import WeightHistoryScreen from "../../src/screens/WeightHistoryScreen"
import { usePlayer } from "../../src/store/PlayerContext"
import { applyThemeMode, COLORS } from "../../src/theme"
import { subscribeToNavigationAlerts } from "../../src/utils/navigationAlerts"

const exitRoutes = Config.exitRoutes

const Stack = createNativeStackNavigator<AppStackParamList>()

type NotificationTarget =
  { screen: "Stretching" | "WeightHistory" } | { screen: "MainTabs"; tab: keyof MainTabParamList }

function resolveRouteFromData(data?: Record<string, any>): NotificationTarget | null {
  if (!data) return null
  if (data.screen) {
    if (data.screen === "Stretching" || data.screen === "WeightHistory") {
      return { screen: data.screen }
    }
    const tabScreens: (keyof MainTabParamList)[] = [
      "Profile",
      "Quests",
      "Dungeons",
      "Workout",
      "History",
    ]
    if (tabScreens.includes(data.screen)) {
      return { screen: "MainTabs", tab: data.screen }
    }
    return null
  }
  if (data.isRest) return { screen: "MainTabs", tab: "Workout" }

  switch (data.type) {
    case "gym-arrival":
      return { screen: "MainTabs", tab: "Workout" }
    case "water":
    case "food":
    case "sleep":
    case "mental":
    case "walking":
      return { screen: "MainTabs", tab: "Profile" }
    default:
      return null
  }
}

function NavigationEventBridge() {
  const navigation = useNavigation<NavigationProp<AppStackParamList>>()

  const handleNotificationResponse = useCallback(
    (response: Notifications.NotificationResponse) => {
      const data = response?.notification?.request?.content?.data as Record<string, any> | undefined
      const target = resolveRouteFromData(data)
      if (!target) return
      if (target.screen === "MainTabs") {
        navigation.navigate("MainTabs", { screen: target.tab })
      } else {
        navigation.navigate(target.screen)
      }
    },
    [navigation],
  )

  useEffect(() => {
    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) handleNotificationResponse(response)
    })

    const subscription = Notifications.addNotificationResponseReceivedListener(
      handleNotificationResponse,
    )
    return () => subscription.remove()
  }, [handleNotificationResponse])

  useEffect(() => {
    return subscribeToNavigationAlerts((id: string) => {
      navigation.navigate("AlertModal", { id })
    })
  }, [navigation])

  return null
}

const AppStack = () => {
  const { settings, resolvedTheme } = usePlayer() as any
  const animationsEnabled = settings?.animationsEnabled ?? true
  const themeMode = resolvedTheme ?? (settings?.themeMode === "light" ? "light" : "dark")
  applyThemeMode(themeMode)

  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        animation: animationsEnabled ? "default" : "none",
        navigationBarColor: COLORS.background,
        contentStyle: {
          backgroundColor: COLORS.background,
        },
      }}
      initialRouteName="MainTabs"
    >
      <Stack.Screen name="MainTabs" component={MainTabNavigator} />
      <Stack.Screen
        name="AlertModal"
        component={AlertModalScreen}
        options={{
          headerShown: false,
          presentation: "transparentModal",
          animation: "none",
          contentStyle: { backgroundColor: "transparent" },
          gestureEnabled: false,
        }}
      />
      <Stack.Screen
        name="Stretching"
        component={StretchingScreen}
        options={{
          headerShown: true,
          title: "STRETCH TIMER",
          presentation: "modal",
          animation: animationsEnabled ? "slide_from_bottom" : "none",
          gestureEnabled: true,
          fullScreenGestureEnabled: true,
          headerStyle: { backgroundColor: COLORS.background },
          headerTintColor: COLORS.textPrimary,
          headerShadowVisible: false,
        }}
      />
      <Stack.Screen
        name="WeightHistory"
        component={WeightHistoryScreen}
        options={{
          headerShown: true,
          title: "WEIGHT HISTORY",
          presentation: "modal",
          animation: animationsEnabled ? "slide_from_bottom" : "none",
          gestureEnabled: true,
          fullScreenGestureEnabled: true,
          headerStyle: { backgroundColor: COLORS.background },
          headerTintColor: COLORS.textPrimary,
          headerShadowVisible: false,
        }}
      />
      <Stack.Screen
        name="HealthConnect"
        component={HealthConnectScreen}
        options={{
          headerShown: true,
          title: "HEALTH CONNECT",
          presentation: "modal",
          animation: animationsEnabled ? "slide_from_bottom" : "none",
          gestureEnabled: true,
          fullScreenGestureEnabled: true,
          headerStyle: { backgroundColor: COLORS.background },
          headerTintColor: COLORS.textPrimary,
          headerShadowVisible: false,
        }}
      />
      {/* IGNITE_GENERATOR_ANCHOR_APP_STACK_SCREENS */}
    </Stack.Navigator>
  )
}

export const AppNavigator = (props: NavigationProps) => {
  const { navigationTheme } = useAppTheme()

  useBackButtonHandler((routeName) => exitRoutes.includes(routeName))

  return (
    <NavigationContainer ref={navigationRef} theme={navigationTheme} {...props}>
      <ErrorBoundary catchErrors={Config.catchErrors}>
        <AppStack />
        <NavigationEventBridge />
        <Overlays />
      </ErrorBoundary>
    </NavigationContainer>
  )
}
