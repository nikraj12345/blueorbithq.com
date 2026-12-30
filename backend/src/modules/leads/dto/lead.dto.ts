import { OmitType, PartialType } from '@nestjs/swagger';
import {
  LeadActivityType,
  LeadSource,
  LeadStatus,
  LeadTemperature,
  PropertyType,
  Requirement,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDate,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { LowerTrim, Trim } from '../../../common/dto/transforms';

const MAX_RUPEES = 2_000_000_000; // ₹200 crore (Int column)

export class CreateLeadDto {
  @Trim()
  @IsString()
  @Length(2, 120)
  name: string;

  @Trim()
  @IsString()
  @IsNotEmpty({ message: 'Phone number is required' })
  phone: string;

  @Trim()
  @IsOptional()
  @IsString()
  alternatePhone?: string;

  @LowerTrim()
  @IsOptional()
  @IsEmail({}, { message: 'Enter a valid email address' })
  email?: string;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  location?: string;

  @IsOptional()
  @IsEnum(Requirement)
  requirement?: Requirement;

  @IsOptional()
  @IsEnum(PropertyType)
  propertyType?: PropertyType;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  configuration?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_RUPEES)
  budgetMin?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_RUPEES)
  budgetMax?: number;

  @IsEnum(LeadSource)
  source: LeadSource;

  @IsOptional()
  @IsEnum(LeadTemperature)
  temperature?: LeadTemperature;

  @IsOptional()
  @IsUUID()
  ownerId?: string;

  @IsOptional()
  @IsUUID()
  interestedPropertyId?: string;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  nextFollowUpAt?: Date;

  /** Optional first note */
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;
}

export class UpdateLeadDto extends PartialType(
  OmitType(CreateLeadDto, ['ownerId', 'notes', 'nextFollowUpAt'] as const),
) {}

export class ChangeLeadStatusDto {
  @IsEnum(LeadStatus)
  status: LeadStatus;

  // class-validator runs decorators bottom-up; with stopAtFirstError the "required" check must be last.
  @ValidateIf((o: ChangeLeadStatusDto) => o.status === LeadStatus.LOST)
  @Trim()
  @MaxLength(200)
  @IsString({ message: 'Select a reason for losing this lead' })
  @IsNotEmpty({ message: 'Select a reason for losing this lead' })
  lostReason?: string;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

export class AssignLeadDto {
  @IsUUID()
  ownerId: string;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class BulkAssignLeadsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  leadIds: string[];

  @IsUUID()
  ownerId: string;
}

export const MANUAL_ACTIVITY_TYPES = [
  LeadActivityType.NOTE,
  LeadActivityType.CALL,
  LeadActivityType.WHATSAPP,
  LeadActivityType.EMAIL,
  LeadActivityType.MEETING,
] as const;
export type ManualActivityType = (typeof MANUAL_ACTIVITY_TYPES)[number];

export const CALL_OUTCOMES = [
  'CONNECTED',
  'NOT_REACHABLE',
  'NO_ANSWER',
  'BUSY',
  'WRONG_NUMBER',
  'CALL_BACK_LATER',
] as const;

export class AddLeadActivityDto {
  @IsIn(MANUAL_ACTIVITY_TYPES)
  type: ManualActivityType;

  @Trim()
  @IsString()
  @Length(1, 5000)
  content: string;

  @IsOptional()
  @IsIn(CALL_OUTCOMES)
  outcome?: (typeof CALL_OUTCOMES)[number];

  /** Optionally schedule the next follow-up in the same action. */
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  nextFollowUpAt?: Date;
}

export class SetFollowUpDto {
  /** null clears the follow-up */
  @ValidateIf((o: SetFollowUpDto) => o.at !== null)
  @Type(() => Date)
  @IsDate()
  at: Date | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export const LEAD_SORTS = ['newest', 'oldest', 'followUp', 'updated'] as const;
export const FOLLOW_UP_FILTERS = ['today', 'overdue', 'upcoming', 'none'] as const;

export class ListLeadsQuery extends PaginationQueryDto {
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsEnum(LeadStatus)
  status?: LeadStatus;

  /** open = everything except WON/LOST */
  @IsOptional()
  @IsIn(['open', 'closed'])
  stage?: 'open' | 'closed';

  @IsOptional()
  @IsEnum(LeadSource)
  source?: LeadSource;

  @IsOptional()
  @IsEnum(LeadTemperature)
  temperature?: LeadTemperature;

  /** A user id, or "unassigned" */
  @IsOptional()
  @ValidateIf((o: ListLeadsQuery) => o.ownerId !== 'unassigned')
  @IsUUID()
  ownerId?: string;

  @IsOptional()
  @IsIn(FOLLOW_UP_FILTERS)
  followUp?: (typeof FOLLOW_UP_FILTERS)[number];

  @Trim()
  @IsOptional()
  @IsString()
  campaign?: string;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  createdFrom?: Date;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  createdTo?: Date;

  @IsOptional()
  @IsIn(LEAD_SORTS)
  sort?: (typeof LEAD_SORTS)[number];
}
