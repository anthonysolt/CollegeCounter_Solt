import pclLogo from "@/assets/league_temp/pcl_logo.jpg";
import neccLogo from "@/assets/league_temp/necc_logo.png";
import longhornLogo from "@/assets/league_temp/longhorn_logo.png";
import cclLogo from "@/assets/league_temp/ccl_logo.png";

export interface League {
  // URL segment for the league's standings page, /leagues/<slug>/standings
  slug: string;
  title: string;
  // Short name shown in the logo placeholder until a logo is added
  abbreviation: string;
  description: string;
  logo?: string;
  // Dark logos get a light backdrop so they show on the dark theme
  logoOnLight?: boolean;
  website?: string;
}

// The competitions on each league's standings page are chosen in Admin >
// Edit/Create > Standings.
// TODO: add descriptions and websites once provided
export const LEAGUES: League[] = [
  {
    slug: "pcl",
    title: "PlayVS College League (PCL)",
    abbreviation: "PCL",
    logo: pclLogo,
    description:
      "League description coming soon. A brief overview of the league, its format and who competes will go here.",
  },
  {
    slug: "necc",
    title: "National Esports Collegiate Conference (NECC)",
    abbreviation: "NECC",
    logo: neccLogo,
    logoOnLight: true,
    description:
      "League description coming soon. A brief overview of the league, its format and who competes will go here.",
  },
  {
    slug: "longhorn",
    title: "Longhorn League",
    abbreviation: "LHL",
    logo: longhornLogo,
    description:
      "League description coming soon. A brief overview of the league, its format and who competes will go here.",
  },
  {
    slug: "ccl",
    title: "Canadian Collegiate League (CCL)",
    abbreviation: "CCL",
    logo: cclLogo,
    description:
      "League description coming soon. A brief overview of the league, its format and who competes will go here.",
  },
];
