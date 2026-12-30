import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  Length,
} from 'class-validator';
import { Trim } from '../../common/dto/transforms';

export class DirectChatDto {
  @IsUUID()
  userId: string;
}

export class MembersDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Pick at least one person' })
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  userIds: string[];
}

export class CreateGroupDto extends MembersDto {
  @Trim()
  @IsString()
  @Length(2, 60, { message: 'Group name must be 2 to 60 characters' })
  name: string;
}

export class RenameGroupDto {
  @Trim()
  @IsString()
  @Length(2, 60, { message: 'Group name must be 2 to 60 characters' })
  name: string;
}

export class SendMessageDto {
  @Trim()
  @IsString()
  @Length(1, 4000, { message: 'Message must be 1 to 4000 characters' })
  body: string;
}

export class MessagesQuery {
  /** Id of the oldest message already loaded. */
  @IsOptional()
  @IsUUID()
  before?: string;
}

export class ReadDto {
  @IsUUID()
  messageId: string;
}
