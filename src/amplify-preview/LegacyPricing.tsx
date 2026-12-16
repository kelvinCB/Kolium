import { LazyMotion, MotionConfig, domAnimation } from 'framer-motion';
import { BrowserRouter } from 'react-router-dom';
import { ThemeProvider } from '../contexts/ThemeContext';
import PricingPage from '../pages/PricingPage';
import '../i18n';

export function LegacyPricing() {
    return <ThemeProvider>
        <BrowserRouter>
            <LazyMotion features={domAnimation}>
                <MotionConfig reducedMotion="user"><PricingPage demoOnly /></MotionConfig>
            </LazyMotion>
        </BrowserRouter>
    </ThemeProvider>;
}
