import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";

import { api } from "../lib/api";
import { keepAccount, useAccount } from "../lib/customerSession";

/**
 * Keeps this device's copy of the account current (D130): favorites or data changed on another phone show up here
 * when the site opens and whenever the person comes back to it. Nothing is drawn.
 */
export function AccountSync() {
  const signedIn = useAccount() !== null;
  const fresh = useQuery({
    queryKey: ["account"],
    queryFn: api.account,
    enabled: signedIn,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (fresh.data) keepAccount(fresh.data);
  }, [fresh.data]);

  return null;
}
