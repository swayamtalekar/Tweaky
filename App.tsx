import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Image,
  ImageSourcePropType,
  KeyboardAvoidingView,
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AlarmRingingModal } from './src/components/AlarmRingingModal';
import { AppProvider, useApp } from './src/context/AppContext';
import { FocusScreen } from './src/screens/FocusScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { MoreScreen } from './src/screens/MoreScreen';
import { NotesScreen } from './src/screens/NotesScreen';
import { TasksScreen } from './src/screens/TasksScreen';
import { hapticLight, hapticSelection, hapticSuccess } from './src/utils/haptics';

type TabKey = 'home' | 'tasks' | 'notes' | 'focus' | 'more';

const TABS: { key: TabKey; label: string; icon: ImageSourcePropType }[] = [
  { key: 'home', label: 'Home', icon: require('./assets/icons/home.png') },
  { key: 'tasks', label: 'Tasks', icon: require('./assets/icons/tasks.png') },
  { key: 'notes', label: 'Notes', icon: require('./assets/icons/notes.png') },
  { key: 'focus', label: 'Focus', icon: require('./assets/icons/focus.png') },
  { key: 'more', label: 'More', icon: require('./assets/icons/more.png') },
];

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

function MainShell() {
  const {
    isReady,
    colors,
    isDark,
    undoEntry,
    triggerUndo,
    clearUndo,
    activeIntervalAlert,
    dismissIntervalAlert,
  } = useApp();
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const fadeAnim = useRef(new Animated.Value(1)).current;

  const switchTab = (next: TabKey) => {
    if (next === activeTab) return;
    hapticSelection();
    fadeAnim.setValue(0.85);
    setActiveTab(next);
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    }).start();
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (activeTab !== 'home') {
        setActiveTab('home');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [activeTab]);

  if (!isReady) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
      edges={['top', 'bottom', 'left', 'right']}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {activeIntervalAlert && (
          <View
            style={[
              styles.intervalBanner,
              { backgroundColor: colors.accent },
            ]}
          >
            <View style={styles.flex}>
              <Text
                style={[styles.intervalBannerTitle, { color: colors.accentText }]}
                numberOfLines={1}
              >
                {activeIntervalAlert.title}
              </Text>
              <Text
                style={[
                  styles.intervalBannerSub,
                  { color: colors.accentText, opacity: 0.8 },
                ]}
              >
                Continuous reminder · every {activeIntervalAlert.intervalMinutes} min
              </Text>
            </View>
            <View style={styles.intervalBannerActions}>
              <Pressable
                onPress={() => {
                  hapticSuccess();
                  dismissIntervalAlert(true);
                }}
                hitSlop={8}
                style={[
                  styles.intervalBannerBtn,
                  { backgroundColor: colors.surface },
                ]}
              >
                <Text
                  style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}
                >
                  Done
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticLight();
                  dismissIntervalAlert(false);
                }}
                hitSlop={8}
              >
                <Text
                  style={{
                    color: colors.accentText,
                    fontSize: 12,
                    fontWeight: '600',
                  }}
                >
                  Later
                </Text>
              </Pressable>
            </View>
          </View>
        )}

        <Animated.View style={[styles.flex, { opacity: fadeAnim }]}>
          {activeTab === 'home' && <HomeScreen />}
          {activeTab === 'tasks' && <TasksScreen />}
          {activeTab === 'notes' && <NotesScreen />}
          {activeTab === 'focus' && <FocusScreen />}
          {activeTab === 'more' && <MoreScreen />}
        </Animated.View>

        {undoEntry && (
          <View
            style={[
              styles.undoBar,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.undoText, { color: colors.text }]} numberOfLines={1}>
              {undoEntry.label}
            </Text>
            <View style={styles.undoActions}>
              <Pressable onPress={triggerUndo} hitSlop={8}>
                <Text style={[styles.undoButton, { color: colors.accent }]}>Undo</Text>
              </Pressable>
              <Pressable onPress={clearUndo} hitSlop={8}>
                <Text style={[styles.undoDismiss, { color: colors.textMuted }]}>✕</Text>
              </Pressable>
            </View>
          </View>
        )}

        <View
          style={[
            styles.tabBar,
            { backgroundColor: colors.surface, borderTopColor: colors.border },
          ]}
        >
          {TABS.map((tab) => {
            const selected = tab.key === activeTab;
            return (
              <Pressable
                key={tab.key}
                onPress={() => switchTab(tab.key)}
                style={styles.tabItem}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={tab.label}
              >
                <Image
                  source={tab.icon}
                  style={[
                    styles.tabIcon,
                    { tintColor: selected ? colors.accent : colors.textMuted },
                  ]}
                />
                <Text
                  style={[
                    styles.tabLabel,
                    {
                      color: selected ? colors.accent : colors.textMuted,
                      fontWeight: selected ? '700' : '500',
                    },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </KeyboardAvoidingView>
      <AlarmRingingModal />
    </SafeAreaView>
  );
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected error' };
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.errorBoundary}>
          <Text style={styles.errorTitle}>Something went wrong</Text>
          <Text style={styles.errorSubtitle}>
            Your saved data is safe on this device. Tap below to reload Tweaky.
          </Text>
          <Text style={styles.errorDetail} numberOfLines={3}>
            {this.state.message}
          </Text>
          <Pressable
            onPress={this.handleReload}
            accessibilityRole="button"
            accessibilityLabel="Reload Tweaky"
            style={styles.errorBtn}
          >
            <Text style={styles.errorBtnText}>Reload App</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppErrorBoundary>
        <AppProvider>
          <MainShell />
        </AppProvider>
      </AppErrorBoundary>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  undoBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  undoText: {
    flex: 1,
    fontSize: 14,
    marginRight: 12,
  },
  undoActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  undoButton: {
    fontSize: 14,
    fontWeight: '700',
  },
  undoDismiss: {
    fontSize: 14,
    fontWeight: '600',
  },
  intervalBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    gap: 12,
  },
  intervalBannerTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  intervalBannerSub: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  intervalBannerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  intervalBannerBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingVertical: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  tabIcon: {
    width: 22,
    height: 22,
    marginBottom: 3,
  },
  tabLabel: {
    fontSize: 11,
  },
  errorBoundary: {
    flex: 1,
    backgroundColor: '#0B0F19',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  errorTitle: {
    color: '#F9FAFB',
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 8,
  },
  errorSubtitle: {
    color: '#D1D5DB',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 12,
  },
  errorDetail: {
    color: '#6B7280',
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 22,
  },
  errorBtn: {
    backgroundColor: '#F9FAFB',
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 12,
  },
  errorBtnText: {
    color: '#111827',
    fontSize: 14,
    fontWeight: '700',
  },
});
