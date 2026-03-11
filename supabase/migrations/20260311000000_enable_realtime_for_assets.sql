-- Enable Realtime for the assets table
-- This allows the client to subscribe to changes using Supabase Realtime
ALTER PUBLICATION supabase_realtime ADD TABLE assets;
