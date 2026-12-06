// ==============================
//  APEX F1 — React Native / Expo Root Application & Navigation
// ==============================
import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DarkTheme, NavigationContainer } from '@react-navigation/native';
import {
  createNativeStackNavigator,
  type NativeStackHeaderProps,
} from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import * as ScreenOrientation from 'expo-screen-orientation';
import React, { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppHeader } from './src/components/Primitives';
import { CircuitsProvider } from './src/context/CircuitsContext';
import { ConfigProvider } from './src/context/ConfigContext';
import { SyncProvider } from './src/context/SyncContext';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { ExploreScreen } from './src/screens/ExploreScreen';
import { LiveScreen } from './src/screens/LiveScreen';
import { AboutScreen } from './src/screens/paddock/AboutScreen';
import { CircuitsDirectoryScreen } from './src/screens/paddock/CircuitsDirectoryScreen';
import { FiaDocsScreen } from './src/screens/paddock/FiaDocsScreen';
import { NewsScreen } from './src/screens/paddock/NewsScreen';
import { PaddockHubScreen } from './src/screens/paddock/PaddockHubScreen';
import { TechnicalUpdatesScreen } from './src/screens/paddock/TechnicalUpdatesScreen';
import { TelemetryHubScreen } from './src/screens/paddock/TelemetryHubScreen';
import { RaceResultsScreen } from './src/screens/season/RaceResultsScreen';
import { SchedulesScreen } from './src/screens/season/SchedulesScreen';
import { SeasonHubScreen } from './src/screens/season/SeasonHubScreen';
import { SeasonMatrixScreen } from './src/screens/season/SeasonMatrixScreen';
import { StandingsScreen } from './src/screens/season/StandingsScreen';
import { COLORS } from './src/theme/tokens';

const Tab = createBottomTabNavigator();
const SeasonStack = createNativeStackNavigator();
const PaddockStack = createNativeStackNavigator();

const APEX_NAV_THEME = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: COLORS.bg,
    card: COLORS.bgElev,
    text: COLORS.text,
    border: COLORS.line,
    primary: COLORS.accent,
  },
};

function StackHeader({ back, options, navigation }: NativeStackHeaderProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top, backgroundColor: COLORS.bg }}>
      <AppHeader
        title={options.title}
        onBack={back ? () => navigation.goBack() : undefined}
      />
    </View>
  );
}

const STACK_SCREEN_OPTIONS = {
  header: (props: NativeStackHeaderProps) => <StackHeader {...props} />,
  contentStyle: { backgroundColor: COLORS.bg },
};

function SeasonNavigator() {
  return (
    <SeasonStack.Navigator screenOptions={STACK_SCREEN_OPTIONS}>
      <SeasonStack.Screen
        name="SeasonHub"
        component={SeasonHubScreen}
        options={{ headerShown: false }}
      />
      <SeasonStack.Screen
        name="Schedules"
        component={SchedulesScreen}
        options={{ title: 'Race Schedules' }}
      />
      <SeasonStack.Screen
        name="Standings"
        component={StandingsScreen}
        options={{ title: 'Championship Standings' }}
      />
      <SeasonStack.Screen
        name="RaceResults"
        component={RaceResultsScreen}
        options={{ title: 'Race Classification' }}
      />
      <SeasonStack.Screen
        name="SeasonMatrix"
        component={SeasonMatrixScreen}
        options={{ title: 'GP Results Matrix' }}
      />
    </SeasonStack.Navigator>
  );
}

function PaddockNavigator() {
  return (
    <PaddockStack.Navigator screenOptions={STACK_SCREEN_OPTIONS}>
      <PaddockStack.Screen
        name="PaddockHub"
        component={PaddockHubScreen}
        options={{ headerShown: false }}
      />
      <PaddockStack.Screen
        name="TechnicalUpdates"
        component={TechnicalUpdatesScreen}
        options={{ title: 'Car Upgrades Matrix' }}
      />
      <PaddockStack.Screen
        name="TelemetryHub"
        component={TelemetryHubScreen}
        options={{ title: 'Telemetry Lab' }}
      />
      <PaddockStack.Screen name="News" component={NewsScreen} options={{ title: 'F1 News Hub' }} />
      <PaddockStack.Screen
        name="FiaDocs"
        component={FiaDocsScreen}
        options={{ title: 'FIA Documents' }}
      />
      <PaddockStack.Screen
        name="CircuitsDirectory"
        component={CircuitsDirectoryScreen}
        options={{ title: 'Circuits Directory' }}
      />
      <PaddockStack.Screen name="About" component={AboutScreen} options={{ title: 'About Apex' }} />
    </PaddockStack.Navigator>
  );
}

export default function App() {
  useEffect(() => {
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
  }, []);

  return (
    <SafeAreaProvider>
      <ConfigProvider>
        <SyncProvider>
          <CircuitsProvider>
            <NavigationContainer theme={APEX_NAV_THEME}>
              <StatusBar style="light" />
              <Tab.Navigator
                initialRouteName="DashboardTab"
                screenOptions={({ route }) => ({
                  headerShown: false,
                  tabBarStyle: {
                    backgroundColor: COLORS.bgElev,
                    borderTopColor: COLORS.line,
                    height: 62,
                    paddingBottom: 8,
                    paddingTop: 6,
                  },
                  tabBarActiveTintColor: COLORS.accent,
                  tabBarInactiveTintColor: COLORS.text3,
                  tabBarLabelStyle: {
                    fontSize: 10,
                    fontWeight: '700',
                  },
                  tabBarIcon: ({ color, size }) => {
                    let icon: keyof typeof Ionicons.glyphMap = 'map-outline';
                    if (route.name === 'ExploreTab') icon = 'planet-outline';
                    else if (route.name === 'DashboardTab') icon = 'grid-outline';
                    else if (route.name === 'LiveTab') icon = 'pulse-outline';
                    else if (route.name === 'SeasonTab') icon = 'trophy-outline';
                    else if (route.name === 'PaddockTab') icon = 'layers-outline';
                    return <Ionicons name={icon} size={size - 1} color={color} />;
                  },
                })}
              >
                <Tab.Screen
                  name="ExploreTab"
                  component={ExploreScreen}
                  options={{ title: 'Explore' }}
                />
                <Tab.Screen
                  name="LiveTab"
                  component={LiveScreen}
                  options={{ title: 'Live' }}
                />
                <Tab.Screen
                  name="DashboardTab"
                  component={DashboardScreen}
                  options={{ title: 'Pitwall' }}
                />
                <Tab.Screen
                  name="SeasonTab"
                  component={SeasonNavigator}
                  options={{ title: 'Season' }}
                />
                <Tab.Screen
                  name="PaddockTab"
                  component={PaddockNavigator}
                  options={{ title: 'Paddock' }}
                />
              </Tab.Navigator>
            </NavigationContainer>
          </CircuitsProvider>
        </SyncProvider>
      </ConfigProvider>
    </SafeAreaProvider>
  );
}
