// M132 (D267): standalone mobile chat client entry point served to phones over
// Tailscale Serve via `startCompanionServer`'s authenticated bootstrap.
import './phoneChat.css'
import { mountPhoneChat } from './phoneChatApp'

mountPhoneChat()
