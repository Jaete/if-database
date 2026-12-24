import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import ProfileBarHandles from './handles';
import '@/styles/components/profileBar.scss';

interface IProps {
  label: string;
  /** 1 to 5. */
  value: number;
}

/** Five segments, read out as "Ofensividade: 4 de 5". */
const ProfileBar = ({ label, value }: IProps) => {
  const handles = useCssHandles(ProfileBarHandles);

  return (
    <span
      className={handles.profileBar}
      role="img"
      aria-label={`${label}: ${value} de 5`}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <i
          key={n}
          className={`${handles.profileBarSegment}${
            n <= value
              ? ` ${applyModifiers(handles.profileBarSegment, 'on')}`
              : ''
          }`}
        />
      ))}
    </span>
  );
};

export default ProfileBar;
