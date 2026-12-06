import type { ConfigContext, ExpoConfig } from 'expo/config';
import { AndroidConfig, type ConfigPlugin, withGradleProperties } from 'expo/config-plugins';
import { version } from './package.json';

const withCustomGradleJvmArgs: ConfigPlugin = (config) => {
	return withGradleProperties(config, (cfg) => {
		AndroidConfig.BuildProperties.updateAndroidBuildProperty(
			cfg.modResults,
			'org.gradle.jvmargs',
			'-Xmx4096m -XX:MaxMetaspaceSize=1024m -XX:+HeapDumpOnOutOfMemoryError',
			{ removePropWhenValueIsNull: false }
		);
		AndroidConfig.BuildProperties.updateAndroidBuildProperty(
			cfg.modResults,
			'org.gradle.workers.max',
			'4',
			{ removePropWhenValueIsNull: false }
		);
		return cfg;
	});
};

export default ({ config }: ConfigContext): ExpoConfig => {
	const isArm64Only =
		process.env.EAS_BUILD_PROFILE === 'production' || process.env.SPEAKON_ANDROID_ARM64_ONLY === '1';
	const buildArchs = isArm64Only ? ['arm64-v8a'] : ['arm64-v8a', 'x86_64'];
	const enableIosMemoryEntitlements = process.env.SPEAKON_IOS_LARGE_MEMORY === '1';
	const easProjectId =
		process.env.EXPO_PUBLIC_EAS_PROJECT_ID?.trim() || '786e5c5d-c515-47e4-ad16-9f28d1d7dc1b';

	const plugins: NonNullable<ExpoConfig['plugins']> = [
		'expo-router',
		'expo-sqlite',
		'expo-secure-store',
		[
			'expo-splash-screen',
			{
				image: './assets/splash-icon.png',
				imageWidth: 200,
				resizeMode: 'contain',
				backgroundColor: '#F6F4EF',
				dark: {
					backgroundColor: '#111311',
				},
			},
		],
		[
			'expo-audio',
			{
				microphonePermission:
					'SpeakOn uses the microphone for on-device Push-to-Talk and Hands-Free spoken language practice.',
			},
		],
		'@siteed/audio-studio',
		[
			'llama.rn',
			{
				enableEntitlements: enableIosMemoryEntitlements,
			},
		],
		[
			'expo-build-properties',
			{
				android: {
					buildArchs,
					ndkVersion: '27.1.12297006',
				},
			},
		],
	];

	return withCustomGradleJvmArgs({
		...config,
		name: 'SpeakOn',
		slug: 'speakon',
		owner: 'aldeon-org',
		version,
		runtimeVersion: {
			policy: 'appVersion',
		},
		orientation: 'portrait',
		icon: './assets/icon.png',
		scheme: 'speakon',
		userInterfaceStyle: 'automatic',
		platforms: ['android', 'ios'],
		ios: {
			bundleIdentifier: 'com.aldeon.speakon',
			supportsTablet: true,
			icon: './assets/icon.png',
			infoPlist: {
				ITSAppUsesNonExemptEncryption: false,
				NSMicrophoneUsageDescription:
					'SpeakOn uses the microphone for on-device Push-to-Talk and Hands-Free spoken language practice.',
			},
		},
		android: {
			package: 'com.aldeon.speakon',
			icon: './assets/icon.png',
			adaptiveIcon: {
				foregroundImage: './assets/adaptive-icon.png',
				monochromeImage: './assets/android-icon-monochrome.png',
				backgroundColor: '#090D1B',
			},
			permissions: ['android.permission.RECORD_AUDIO'],
		},
		web: {
			favicon: './assets/favicon.png',
		},
		extra: {
			...config.extra,
			eas: {
				projectId: easProjectId,
			},
		},

		plugins,
		experiments: {
			typedRoutes: true,
		},
	});
};
