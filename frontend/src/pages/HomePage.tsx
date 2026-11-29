import { BusinessDirectory } from "../components/BusinessDirectory";
import { Favorites } from "../components/Favorites";
import { ForBusinesses } from "../components/ForBusinesses";
import { HomeHero } from "../components/HomeHero";
import { HowItWorks } from "../components/HowItWorks";
import { Promises } from "../components/Promises";

export function HomePage() {
  return (
    <>
      <HomeHero />
      <Promises />
      <Favorites />
      <BusinessDirectory />
      <HowItWorks />
      <ForBusinesses />
    </>
  );
}
