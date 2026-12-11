
import "./globals.css";
export const metadata={title:"Pool Scout — New-Pool Scout Agent",description:"An autonomous agent that screens new Solana pools and writes a grounded daily brief. Data by CoinGecko."};
export default function RootLayout({children}:{children:React.ReactNode}){
  return <html lang="en"><body>{children}</body></html>;
}
