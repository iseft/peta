// Jest runs in Node, where react-native-libsodium's native module does not
// exist; the WebAssembly build of libsodium has the same API.
import sodium from 'libsodium-wrappers-sumo';

export default sodium;
