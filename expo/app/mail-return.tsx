import { Redirect } from "expo-router";

// The Google sheet returns here; the Gmail screen finishes the connection.
export default function MailReturn() {
  return <Redirect href="/mail" />;
}
