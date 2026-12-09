import { BusinessDirectory } from "../components/BusinessDirectory";
import { Favorites } from "../components/Favorites";
import { ForBusinesses } from "../components/ForBusinesses";
import { HomeHero } from "../components/HomeHero";
import { HowItWorks } from "../components/HowItWorks";
import { MobileHome } from "../components/MobileHome";
import { Promises } from "../components/Promises";

/**
 * On a computer: the welcome block, the promises, favorites, businesses and how it works. On a phone (D133) the
 * useful part comes first: a greeting with the search and the rubros, favorites and businesses; the promises and
 * the rest go after them.
 */
export function HomePage() {
  return (
    <div className="flex flex-col">
      <MobileHome />
      <HomeHero />
      <div className="max-md:order-3">
        <Promises />
      </div>
      <Favorites />
      <BusinessDirectory />
      <div className="max-md:order-4">
        <HowItWorks />
      </div>
      <div className="max-md:order-5">
        <ForBusinesses />
      </div>
    </div>
  );
}
