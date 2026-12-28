// Monday to Saturday 09:00 to 18:00, the default week, for the occupancy test.
import { parseBusinessHours } from "../src/lib/business-hours";

export const DEFAULT_BUSINESS_HOURS_FOR_TEST = parseBusinessHours(null);
