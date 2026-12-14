const React = require('react');
const { StatusBar } = require('react-native');
const { NavigationContainer, DarkTheme } = require('@react-navigation/native');
const { createBottomTabNavigator } = require('@react-navigation/bottom-tabs');
const { SafeAreaProvider } = require('react-native-safe-area-context');
const { enableScreens } = require('react-native-screens');

// Android 端 react-native-screens 的原生模块没有链接（见 react-native.config.js），
// 默认启用时 bottom-tabs 会去渲染原生 RNSScreen，启动即报
// "No ViewManager found for class RNSScreen"。关掉之后 bottom-tabs 用回普通 View。
enableScreens(false);

const PanelScreen = require('./ui/screens/PanelScreen');
const TodayScreen = require('./ui/screens/TodayScreen');
const StudyScreen = require('./ui/screens/StudyScreen');
const SettingsScreen = require('./ui/screens/SettingsScreen');
const { Icon } = require('./ui/components/ui');
const { C } = require('./ui/theme');
const store = require('./store/store');

const Tab = createBottomTabNavigator();

const navTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: C.bg,
    card: '#0D1118',
    border: C.border,
    primary: C.accent,
    text: C.text,
  },
};

const TAB_ICON = { Panel: 'chart', Today: 'calendar', Study: 'book', Settings: 'ripple' };

/**
 * 说明：这里只用 bottom-tabs，不用 native-stack。
 * 原因：native-stack 依赖 react-native-screens，而它附带 C++（CMake + NDK），
 * 在没有 NDK 的机器上会让构建卡住；详情页改用 RN 内置 Modal 实现，
 * 少一个原生依赖，构建链更短。
 */
function Tabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: {
          backgroundColor: '#0D1118',
          borderTopColor: C.border,
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarActiveTintColor: C.text,
        tabBarInactiveTintColor: '#4A566B',
        tabBarLabelStyle: { fontSize: 10, letterSpacing: 0.3 },
        tabBarIcon: ({ focused }) => (
          <Icon name={TAB_ICON[route.name]} size={19} color={focused ? C.text : '#4A566B'} />
        ),
      })}
    >
      <Tab.Screen name="Panel" component={PanelScreen} options={{ title: '面板' }} />
      <Tab.Screen name="Today" component={TodayScreen} options={{ title: '今日' }} />
      <Tab.Screen name="Study" component={StudyScreen} options={{ title: '学识' }} />
      <Tab.Screen name="Settings" component={SettingsScreen} options={{ title: '我的' }} />
    </Tab.Navigator>
  );
}

function App() {
  React.useEffect(() => {
    store.init();
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />
      <NavigationContainer theme={navTheme}>
        <Tabs />
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

module.exports = App;
