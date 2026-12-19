/* c8 ignore start */

/** Only the properties we read, the other ones from the API are dropped by slimLogicalServers() */
export interface Server {
	Domain: string;
	ExitIP: string;
	Label?: string | null;
	ServicesDown?: number | null;
	Status: number;

	// Below are the properties provided by the API not used by the extension:

	// ID?: string | number;
	// EntryIP: string;
	// MaxSpeed: number;
	// Generation: number;
	// Enabled: boolean | number;
	// ServicesDownPublicReason?: string | null;
	// ServicesDownDetailedReason?: string | null;
	// EndOfLife?: number | null;
	// X25519PublicKey?: string | null;
	// LoadUpdateTime?: number | null;
	// Bytes?: number | null;
	// Load?: number | null;
}

/* c8 ignore stop */
