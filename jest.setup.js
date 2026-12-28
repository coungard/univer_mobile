/* eslint-env jest */
// The picker is a native module (issue #94); Jest has no native side, so it is replaced as a whole.
jest.mock('react-native-image-crop-picker', () => {
  const picker = {
    openPicker: jest.fn(),
    openCamera: jest.fn(),
    openCropper: jest.fn(),
    clean: jest.fn(() => Promise.resolve()),
    cleanSingle: jest.fn(() => Promise.resolve()),
  };
  return { __esModule: true, default: picker, ...picker };
});
jest.mock('@react-native-community/netinfo', () => require('@react-native-community/netinfo/jest/netinfo-mock.js'));
jest.mock('react-native-get-random-values', () => ({}));
jest.mock('react-native-mmkv', () => ({ createMMKV: jest.fn(), deleteMMKV: jest.fn() }));
jest.mock('react-native-keychain', () => ({
  getGenericPassword: jest.fn().mockResolvedValue(false),
  setGenericPassword: jest.fn().mockResolvedValue(true),
  resetGenericPassword: jest.fn().mockResolvedValue(true),
}));
