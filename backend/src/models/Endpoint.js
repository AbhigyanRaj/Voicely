import mongoose from 'mongoose';

/**
 * A speech-to-speech endpoint: one voice agent a developer configures, with its
 * own secret key. A client connects to /api/v1/s2s with that key, streams
 * microphone audio in, and gets the agent's voice back.
 *
 * Sessions on an endpoint always run on the owner's own provider keys (see
 * services/providerKeys.js), never on the platform's. The in-browser sandbox is
 * the only thing that runs on the platform's keys.
 */
const endpointSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 80,
  },
  // The agent's instructions: who it is and what it should do.
  instructions: {
    type: String,
    default: '',
    maxlength: 6000,
  },
  // What the agent says first. Empty means it waits for the caller to speak.
  greeting: {
    type: String,
    default: '',
    maxlength: 300,
  },
  // A key of config/languages.js LANGUAGES.
  language: {
    type: String,
    default: 'en-US',
  },
  // Cartesia voice id. Empty means the language's default voice.
  voiceId: {
    type: String,
    default: '',
  },
  status: {
    type: String,
    enum: ['active', 'paused'],
    default: 'active',
  },
  // SHA-256 of the raw key. The raw key is shown once and never stored.
  keyHash: {
    type: String,
    required: true,
    select: false,
  },
  // First characters of the key, for recognising it in the dashboard.
  keyPrefix: {
    type: String,
    required: true,
  },
  usage: {
    sessions: { type: Number, default: 0 },
    seconds: { type: Number, default: 0 },
  },
  lastUsedAt: {
    type: Date,
    default: null,
  },
}, { timestamps: true, collection: 'endpoints' });

endpointSchema.index({ keyHash: 1 }, { unique: true });

/** The fields the dashboard and the API return. Never the hash. */
endpointSchema.methods.toPublic = function toPublic() {
  return {
    id: String(this._id),
    name: this.name,
    instructions: this.instructions,
    greeting: this.greeting,
    language: this.language,
    voiceId: this.voiceId,
    status: this.status,
    keyPrefix: this.keyPrefix,
    usage: { sessions: this.usage?.sessions || 0, seconds: this.usage?.seconds || 0 },
    lastUsedAt: this.lastUsedAt,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

const Endpoint = mongoose.model('Endpoint', endpointSchema);

export default Endpoint;
