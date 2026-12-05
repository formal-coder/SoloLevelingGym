import { StyleSheet, TouchableOpacity, View } from "react-native"
import { MaterialCommunityIcons } from "@expo/vector-icons"
import { BottomTabBarButtonProps, createBottomTabNavigator } from "@react-navigation/bottom-tabs"
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated"

import type { MainTabParamList } from "./navigationTypes"
import DailyQuestsScreen from "../../src/screens/DailyQuestsScreen"
import DungeonsScreen from "../../src/screens/DungeonsScreen"
import HistoryScreen from "../../src/screens/HistoryScreen"
import HunterProfileScreen from "../../src/screens/HunterProfileScreen"
import WorkoutScreen from "../../src/screens/WorkoutScreen"
import { usePlayer } from "../../src/store/PlayerContext"
import { applyThemeMode, COLORS, FONTS, FONT_SIZES } from "../../src/theme"

const Tab = createBottomTabNavigator<MainTabParamList>()

function AnimatedTabButton({
  children,
  onPress,
  onLongPress,
  style,
  accessibilityRole,
  accessibilityState,
}: BottomTabBarButtonProps) {
  const scale = useSharedValue(1)

  const handlePressIn = () => {
    scale.value = withSpring(0.86, { damping: 15, stiffness: 400 })
  }

  const handlePressOut = () => {
    scale.value = withTiming(1, { duration: 180, easing: Easing.out(Easing.quad) })
  }

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }))

  return (
    <TouchableOpacity
      onPress={onPress}
      onLongPress={onLongPress ?? undefined}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole={accessibilityRole}
      accessibilityState={accessibilityState}
      style={[style, tabBtnStyles.button]}
      activeOpacity={1}
    >
      <Animated.View style={[tabBtnStyles.inner, animStyle]}>{children}</Animated.View>
    </TouchableOpacity>
  )
}

const tabBtnStyles = StyleSheet.create({
  button: {
    flex: 1,
  },
  inner: {
    alignItems: "center",
    flex: 1,
    justifyContent: "center",
  },
})

const tabIcons: Record<keyof MainTabParamList, [string, string]> = {
  Profile: ["shield-crown", "shield-crown-outline"],
  Quests: ["clipboard-list", "clipboard-list-outline"],
  Dungeons: ["gate", "gate"],
  Workout: ["sword-cross", "sword-cross"],
  History: ["ghost", "ghost-outline"],
}

export function MainTabNavigator() {
  const { settings, resolvedTheme } = usePlayer() as any
  const themeMode = resolvedTheme ?? (settings?.themeMode === "light" ? "light" : "dark")
  applyThemeMode(themeMode)

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerStyle: {
          backgroundColor: COLORS.background,
          elevation: 0,
          shadowOpacity: 0,
          borderBottomWidth: 1,
          borderBottomColor: COLORS.surfaceBorder,
        },
        headerTintColor: COLORS.textPrimary,
        headerTitleStyle: {
          fontFamily: FONTS.heading,
          fontSize: FONT_SIZES.lg,
          fontWeight: "700",
          letterSpacing: 1,
        },
        sceneStyle: {
          backgroundColor: COLORS.background,
        },
        tabBarButton: (props) => <AnimatedTabButton {...props} />,
        tabBarIcon: ({ focused, color, size }) => {
          const [active, inactive] = tabIcons[route.name]
          return (
            <View style={focused ? styles.activeIconContainer : undefined}>
              <MaterialCommunityIcons
                name={(focused ? active : inactive) as any}
                size={size}
                color={color}
              />
            </View>
          )
        },
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: COLORS.textMuted,
        tabBarStyle: {
          backgroundColor: COLORS.background,
          borderTopWidth: 1,
          borderTopColor: COLORS.surfaceBorder,
          height: 85,
          paddingBottom: 25,
          paddingTop: 8,
        },
        tabBarLabelStyle: {
          fontFamily: FONTS.body,
          fontSize: FONT_SIZES.xs,
          fontWeight: "600",
          marginTop: 2,
        },
      })}
    >
      <Tab.Screen
        name="Profile"
        component={HunterProfileScreen}
        options={{ title: "Hunter", headerTitle: "HUNTER PROFILE" }}
      />
      <Tab.Screen
        name="Quests"
        component={DailyQuestsScreen}
        options={{ title: "Quests", headerTitle: "DAILY QUEST" }}
      />
      <Tab.Screen
        name="Dungeons"
        component={DungeonsScreen}
        options={{ title: "Dungeons", headerTitle: "DUNGEONS" }}
      />
      <Tab.Screen
        name="Workout"
        component={WorkoutScreen}
        options={{ title: "Workout", headerTitle: "ACTIVE DUNGEON" }}
      />
      <Tab.Screen
        name="History"
        component={HistoryScreen}
        options={{ title: "Shadow", headerTitle: "SHADOW ARMY" }}
      />
    </Tab.Navigator>
  )
}

const styles = StyleSheet.create({
  activeIconContainer: {
    elevation: 4,
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
  },
})
