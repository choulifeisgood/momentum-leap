import { Redirect } from "expo-router";

// The Google sheet returns here; the Google Docs screen finishes the connection.
export default function DocsReturn() {
  return <Redirect href="/docs" />;
}
